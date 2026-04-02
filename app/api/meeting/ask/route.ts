import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { getProject } from '@/lib/projects';

// Define the structure for an ask request body
interface AskRequestBody {
  question: string;
  transcript: string;        // the live transcript so far (joined TranscriptLine texts)
  projectId: string;
  recentContext: string;    // last 500 chars of transcript — most recent conversation
}

export async function POST(request: Request) {
  const startTime = Date.now()
  try {
    const { question, transcript, projectId, recentContext }: AskRequestBody = await request.json();

    if (!question || !transcript || !projectId) {
      return NextResponse.json(
        { error: 'Missing required fields: question, transcript, or projectId' }, 
        { status: 400 }
      );
    }

    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');
    
    // Get project to provide memory context
    let memoryContext = '';
    let project = null;
    try {
      project = getProject(projectId);
      if (project && project.meetings.length > 0) {
        const meetings = project.meetings;
        const meetingCount = meetings.length;
        
        // Build a simplified memory context string based on meeting summaries and key points
        memoryContext = `PROJECT CONTEXT: ${project.name}\n`;
        memoryContext += `Previous meetings: ${meetingCount}\n`;
        
        if (meetingCount > 0) {
          // Include information from recent meetings
          const recentMeetings = meetings.slice(-3); // Only get last 3 meetings for prompt efficiency
          
          for (const meeting of recentMeetings) {
            memoryContext += `\n${new Date(meeting.date).toLocaleDateString()} meeting:\n`;
            
            // Include decisions if available
            if (meeting.decisions && meeting.decisions.length > 0) {
              memoryContext += "Decisions: ";
              memoryContext += meeting.decisions.slice(0, 3).join('; ') + "\n";
            }
            
            // Include key open questions
            if (meeting.openQuestions && meeting.openQuestions.length > 0) {
              memoryContext += "Open questions: ";
              memoryContext += meeting.openQuestions.slice(0, 3).join('; ') + "\n";
            }
            
            // Include key assumptions
            if (meeting.assumptions && meeting.assumptions.length > 0) {
              memoryContext += "Unverified assumptions: ";
              memoryContext += meeting.assumptions.slice(0, 3).join('; ') + "\n";
            }
            
            // Include summary if available
            if (meeting.summary) {
              memoryContext += `Summary: ${meeting.summary}\n`;
            }
          }
        }
      }
    } catch (projectError) {
      console.error('[ask/api] Error loading project for memory:', projectError);
      // Continue without memory context if project load fails
    }

    // Construct the full prompt
    let fullPrompt = `You are a meeting assistant for a UX/UI designer currently in a live meeting.\n`;
    fullPrompt += `Answer the question below based on the meeting transcript provided.\n`;
    fullPrompt += `Be extremely concise — maximum 3 sentences. The designer is reading this on their phone mid-meeting.\n`;
    fullPrompt += `If the answer isn't in the transcript, say so in one sentence.\n`;
   
    // Add project context if available
    if (memoryContext.trim()) {
      fullPrompt += `If project memory is relevant, reference it briefly.\n\n`;
      fullPrompt += `[PROJECT MEMORY — see context above, this can inform your answer]\n`;
      fullPrompt += `${memoryContext}\n`;
    } else {
      fullPrompt += `\n`;
    }

    fullPrompt += `TRANSCRIPT SO FAR:\n`;
    
    // Truncate transcript to last 3000 chars to keep response fast
    const truncatedTranscript = transcript.length > 3000 
      ? transcript.substring(transcript.length - 3000) 
      : transcript;
    
    fullPrompt += truncatedTranscript;
    fullPrompt += `\n\nRECENT CONTEXT:\n${recentContext.substring(recentContext.length - Math.min(500, recentContext.length))}`;
    fullPrompt += `\n\nQUESTION: ${question}`;

    const model = genAI.getGenerativeModel({ 
      model: 'gemini-2.0-flash' // Using the standard model as opposed to live
    });

    // Create a generation function with time constraint (attempt to stay under 8 seconds)
    const result = await model.generateContent(fullPrompt);
    const response = result.response;
    
    if (!response) {
      throw new Error('No response from AI service');
    }

    const answer = response.text() || 'Could not get a response. Try again.';
    
    const elapsed = Date.now() - startTime;
    console.log(`[ask/api] "${question.substring(0, 30)}..." responded in ${elapsed}ms`);

    return NextResponse.json({ answer: answer.trim(), responseTimeMs: elapsed });
  } catch (error) {
    console.error('[ask/api] Error handling ask request:', error);
    
    // Return a default answer if there's an error
    return NextResponse.json({ 
      answer: 'Could not get a response. Try again.' 
    }, { 
      status: 500 
    });
  }
}