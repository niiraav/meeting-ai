import { Project, Meeting } from '@/types'

/**
 * Checks if two strings share more than 4 consecutive words
 */
function hasConsecutiveWordsOverlap(str1: string, str2: string, minOverlap = 4): boolean {
  const words1 = str1.toLowerCase().split(/\s+/).filter(w => w.length >= 3); // Skip very short words
  const words2 = str2.toLowerCase().split(/\s+/).filter(w => w.length >= 3);

  for (let i = 0; i <= words1.length - minOverlap; i++) {
    const subseq = words1.slice(i, i + minOverlap);
    for (let j = 0; j <= words2.length - minOverlap; j++) {
      const subseq2 = words2.slice(j, j + minOverlap);
      if (subseq.every(word => subseq2.includes(word))) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Deduplicates items based on similarity
 */
function deduplicateBySimilarity(items: string[]): string[] {
  const uniqueItems: string[] = [];
  for (const item of items) {
    if (!uniqueItems.some(unique => hasConsecutiveWordsOverlap(item, unique))) {
      uniqueItems.push(item);
    }
  }
  return uniqueItems;
}

/**
 * Builds a memory brief from project data with prioritized compression
 */
export function buildMemoryBrief(project: Project): any { // Use any temporarily to allow return type
  const meetings = project.meetings;
  const meetingCount = meetings.length;

  if (meetingCount === 0) {
    const emptyBrief: any = {
      projectName: project.name,
      meetingCount: 0,
      lastMeetingDate: '',
      openQuestions: [],
      recentDecisions: [],
      unresolvedBlockers: [],
      unverifiedAssumptions: [],
      pendingActionItems: [],
      lastMeetingSummary: '',
      tokenEstimate: 0
    };
    return emptyBrief;
  }

  // Collect items from all meetings
  let allOpenQuestions: string[] = [];
  let allRecentDecisions: string[] = [];
  let allUnresolvedBlockers: string[] = [];
  let allUnverifiedAssumptions: string[] = [];
  let allPendingActionItems: string[] = [];

  // Process meetings in reverse chronological order (most recent first)
  const reversedMeetings = [...meetings].reverse();

  // Collect open questions from all meetings
  for (const meeting of meetings) {
    allOpenQuestions = allOpenQuestions.concat(meeting.openQuestions);
  }

  // Take decisions from only the last 2 meetings
  const recentMeetingCount = Math.min(2, reversedMeetings.length);
  for (let i = 0; i < recentMeetingCount; i++) {
    allRecentDecisions = allRecentDecisions.concat(reversedMeetings[i].decisions);
  }

  // Collect blockers from all meetings
  for (const meeting of meetings) {
    allUnresolvedBlockers = allUnresolvedBlockers.concat(meeting.blockers);
  }

  // Collect assumptions from all meetings
  for (const meeting of meetings) {
    allUnverifiedAssumptions = allUnverifiedAssumptions.concat(meeting.assumptions);
  }

  // Collect pending action items from all meetings (items not marked as done)
  for (const meeting of meetings) {
    const pendingItems = meeting.actionItems.filter(item => !item.done).map(item => item.text);
    allPendingActionItems = allPendingActionItems.concat(pendingItems);
  }

  // Apply deduplication
  const dedupedOpenQuestions = deduplicateBySimilarity(allOpenQuestions).slice(0, 8);
  const dedupedRecentDecisions = deduplicateBySimilarity(allRecentDecisions).slice(0, 6);
  const dedupedUnresolvedBlockers = deduplicateBySimilarity(allUnresolvedBlockers).slice(0, 4);
  const dedupedUnverifiedAssumptions = deduplicateBySimilarity(allUnverifiedAssumptions).slice(0, 6);
  const dedupedPendingActionItems = deduplicateBySimilarity(allPendingActionItems).slice(0, 5);

  // Get last meeting summary (from the most recent meeting)
  const lastMeeting = reversedMeetings[0];
  const lastMeetingSummary = lastMeeting.summary || '';
  const lastMeetingDate = lastMeeting.date;

  // Build the brief
  const brief: any = {
    projectName: project.name,
    meetingCount,
    lastMeetingDate,
    openQuestions: dedupedOpenQuestions,
    recentDecisions: dedupedRecentDecisions,
    unresolvedBlockers: dedupedUnresolvedBlockers,
    unverifiedAssumptions: dedupedUnverifiedAssumptions,
    pendingActionItems: dedupedPendingActionItems,
    lastMeetingSummary,
    tokenEstimate: 0  // Will calculate this later
  };

  // Calculate the token estimate after building the full brief
  const prompt = buildMemoryPrompt(brief);
  brief.tokenEstimate = estimateTokens(prompt);

  return brief;
}

/**
 * Converts a memory brief into a prompt string for Gemini
 */
export function buildMemoryPrompt(brief: any): string {
  if (brief.meetingCount === 0) {
    return ''; // Return empty string if no meetings
  }

  const sections: string[] = [
    `=== PROJECT MEMORY: ${brief.projectName} ===`,
    `${brief.meetingCount} previous meeting(s). Last met: ${formatDate(brief.lastMeetingDate)}.`,
    '\nRECENT SUMMARY'  // Note: if lastMeetingSummary is empty, we handle that below
  ];

  if (brief.lastMeetingSummary) {
    sections.push(brief.lastMeetingSummary);
  }

  // Add sections only if their arrays contain items
  if (brief.recentDecisions && brief.recentDecisions.length > 0) {
    sections.push('\nDECISIONS ALREADY MADE (do not re-litigate these)');
    for (const decision of brief.recentDecisions) {
      sections.push(`- ${decision}`);
    }
  }

  if (brief.openQuestions && brief.openQuestions.length > 0) {
    sections.push('\nSTILL OPEN — UNRESOLVED QUESTIONS');
    for (const question of brief.openQuestions) {
      sections.push(`- ${question}`);
    }
  }

  if (brief.unverifiedAssumptions && brief.unverifiedAssumptions.length > 0) {
    sections.push('\nUNVERIFIED ASSUMPTIONS (flag if these come up again)');
    for (const assumption of brief.unverifiedAssumptions) {
      sections.push(`- ${assumption}`);
    }
  }

  if (brief.pendingActionItems && brief.pendingActionItems.length > 0) {
    sections.push('\nPENDING ACTIONS');
    for (const actionItem of brief.pendingActionItems) {
      sections.push(`- ${actionItem}`);
    }
  }

  if (brief.unresolvedBlockers && brief.unresolvedBlockers.length > 0) {
    sections.push('\nBLOCKERS');
    for (const blocker of brief.unresolvedBlockers) {
      sections.push(`- ${blocker}`);
    }
  }

  sections.push('\n=== END PROJECT MEMORY ===');

  return sections.join('\n');
}

/**
 * Truncates memory brief sections if needed to stay under token limit
 */
export function ensureTokenLimit(brief: any, maxTokens = 1800): any {
  if (brief.tokenEstimate <= maxTokens) {
    return brief; // Already under limit
  }

  const originalTokenEstimate = brief.tokenEstimate;
  let truncated = false;

  // Try truncating lowest priority items first
  while (brief.tokenEstimate > maxTokens) {
    // Strategy: Try reducing lower-priority items
    // Order: assumptions -> action items -> blockers -> recent decisions
    // We do not truncate open questions or recent decisions unless absolutely necessary

    // 1. Truncate assumptions if they exist
    if (brief.unverifiedAssumptions.length > 0) {
      brief.unverifiedAssumptions.pop();
      truncated = true;
    }
    // 2. Truncate pending action items
    else if (brief.pendingActionItems.length > 0) {
      brief.pendingActionItems.pop();
      truncated = true;
    }
    // 3. Truncate blockers (not super critical like the others)
    else if (brief.unresolvedBlockers.length > 0) {
      brief.unresolvedBlockers.pop();
      truncated = true;
    }
    // 4. Only as a last resort, reduce recent decisions (but keep at least 1 if we can)
    else if (brief.recentDecisions.length > 1) {
      brief.recentDecisions.pop();
      truncated = true;
    }
    // If we're still over, try harder by limiting everything
    else {
      break; // Prevent infinite loop if everything's already minimized
    }

    // Recalculate token count
    const prompt = buildMemoryPrompt(brief);
    brief.tokenEstimate = estimateTokens(prompt);

    if (!truncated) break; // Safety check
  }

  if (originalTokenEstimate !== brief.tokenEstimate) {
    console.warn(`Memory prompt truncated from ${originalTokenEstimate} to ${brief.tokenEstimate} tokens`);
  }

  return brief;
}

/**
 * Helper to estimate tokens from text (rough approximation)
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

// Helper function to format date as 'DD MMM YYYY'
function formatDate(dateString: string): string {
  const date = new Date(dateString);
  const day = date.getDate();
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = months[date.getMonth()];
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}