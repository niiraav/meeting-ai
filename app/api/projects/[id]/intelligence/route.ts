import { NextResponse } from 'next/server';
import { getProject } from '@/lib/projects';

// Helper function to get stopwords for text analysis
function getStopWords(): string[] {
  return ['the', 'a', 'an', 'is', 'are', 'was', 'were', 'in', 'on', 'at', 'to', 'for', 'of', 'and', 'or', 'but', 'it', 'this', 'that', 'with', 'from', 'by', 'be', 'have', 'has', 'had', 'will', 'would', 'could', 'should', 'do', 'does', 'did', 'not', 'we', 'i', 'you', 'they', 'he', 'she', 'them', 'me', 'him', 'her', 'us'];
}

// Check if two strings are similar (based on word overlap)
function isStringSimilar(str1: string, str2: string, threshold: number = 3): boolean {
  const words1 = str1.toLowerCase().split(/\W+/).filter(w => w.length > 2 && !getStopWords().includes(w));
  const words2 = str2.toLowerCase().split(/\W+/).filter(w => w.length > 2 && !getStopWords().includes(w));
  
  // Count common words
  const commonWords = words1.filter(word => words2.includes(word));
  return commonWords.length >= threshold;
}

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const project = getProject(params.id);
    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    if (!project.meetings || project.meetings.length === 0) {
      return NextResponse.json({
        recurringThemes: [],
        stuckQuestions: [],
        assumptionCount: 0,
        allAssumptions: [],
        momentumStatus: 'active',
        daysSinceLastMeeting: 0,
        totalDecisions: 0,
        totalOpenQuestions: 0,
        resolvedQuestions: 0
      });
    }

    // Sort meetings by date (oldest to newest)
    const meetings = [...project.meetings].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    // Calculate days since last meeting
    const lastMeeting = meetings[meetings.length - 1];
    const lastMeetingDate = new Date(lastMeeting.date);
    const today = new Date();
    const diffTime = Math.abs(today.getTime() - lastMeetingDate.getTime());
    const daysSinceLastMeeting = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    // Determine momentum status
    let momentumStatus: 'active' | 'slowing' | 'stalled' = 'active';
    if (daysSinceLastMeeting > 30) {
      momentumStatus = 'stalled';
    } else if (daysSinceLastMeeting > 14) {
      momentumStatus = 'slowing';
    }

    // Compute recurring themes - topics appearing in 3+ meetings
    // 1. Collect all decisions and open questions into one text corpus
    const allTextItems: string[] = [];
    for (const meeting of meetings) {
      allTextItems.push(...meeting.decisions);
      allTextItems.push(...meeting.openQuestions);
    }

    // 2. Identify recurring themes (items appearing in 3+ different meetings)
    const recurringThemes: string[] = [];
    const uniqueTextItems = [...new Set(allTextItems)]; // Get unique items
    
    for (const item of uniqueTextItems) {
      let occurrenceCount = 0;
      for (const meeting of meetings) {
        // Check if this item appears in this meeting
        const includesAnyDecision = meeting.decisions.some(dec => isStringSimilar(dec, item));
        const includesAnyQuestion = meeting.openQuestions.some(q => isStringSimilar(q, item));
        if (includesAnyDecision || includesAnyQuestion) {
          occurrenceCount++;
        }
      }
      
      // If appears in 3+ meetings, add as recurring theme
      if (occurrenceCount >= 3) {
        recurringThemes.push(item);
      }
    }
    
    // Limit to top 5 recurring themes
    const topThemes = recurringThemes.slice(0, 5);

    // Compute stuck questions - open questions appearing in 2+ meetings
    // This time counting unique open questions that appear in multiple meetings
    const allOpenQuestionsFlat: { text: string; meetingIndex: number }[] = [];
    meetings.forEach((meeting, index) => {
      meeting.openQuestions.forEach(question => {
        allOpenQuestionsFlat.push({ text: question, meetingIndex: index });
      });
    });

    const stuckQuestionsMap = new Map<string, number>(); // Maps question text to meeting count
    for (const { text } of allOpenQuestionsFlat) {
      if (!stuckQuestionsMap.has(text)) {
        // Count how many meetings this exact (or similar) question appears in
        let meetingCount = 0;
        for (const meeting of meetings) {
          const questionAppears = meeting.openQuestions.some(q => isStringSimilar(q, text, 2));
          if (questionAppears) meetingCount++;
        }
        
        if (meetingCount >= 2) {
          stuckQuestionsMap.set(text, meetingCount);
        }
      }
    }

    // Transform to list of unique questions
    const stuckQuestions = Array.from(stuckQuestionsMap.keys()).slice(0, 3);

    // Calculate assumptions statistics
    const allAssumptions: string[] = [];
    meetings.forEach(m => allAssumptions.push(...m.assumptions));
    const assumptionCount = allAssumptions.length;

    // Calculate total metrics
    let totalDecisions = 0, totalOpenQuestions = 0;
    for (const meeting of meetings) {
      totalDecisions += meeting.decisions.length;
      totalOpenQuestions += meeting.openQuestions.length;
    }

    // Calculate resolved questions - open questions from earlier meetings resolved later
    let resolvedQuestions = 0;
    const totalResolvedQuestions = new Set<string>();
    
    for (let i = 0; i < meetings.length; i++) {
      const earlierMeeting = meetings[i];
      
      for (let j = i + 1; j < meetings.length; j++) {
        const laterMeeting = meetings[j];
        
        for (const openQuestion of earlierMeeting.openQuestions) {
          // Check if this question appears in the later meeting's decisions
          const foundInLater = laterMeeting.decisions.some(dec => {
            const questionWords = openQuestion.toLowerCase().split(/\W+/).filter(w => w.length > 2);
            const decisionWords = dec.toLowerCase().split(/\W+/).filter(w => w.length > 2);
            
            // Count how many words from the question appear in the decision
            const commonWords = questionWords.filter(word => decisionWords.includes(word));
            return commonWords.length >= 4; // At least 4 overlapping words indicate resolution
          });
          
          if (foundInLater) {
            resolvedQuestions++;
            totalResolvedQuestions.add(openQuestion);
          }
        }
      }
    }

    return NextResponse.json({
      recurringThemes: topThemes,
      stuckQuestions,
      assumptionCount,
      allAssumptions,
      momentumStatus,
      daysSinceLastMeeting,
      totalDecisions,
      totalOpenQuestions,
      resolvedQuestions: totalResolvedQuestions.size
    });
  } catch (error) {
    console.error('Error computing project intelligence:', error);
    return NextResponse.json({ error: 'Failed to compute intelligence' }, { status: 500 });
  }
}