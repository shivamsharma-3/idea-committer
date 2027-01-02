// A private conversation must never be turned into a publicly accessible receipt.
export function privateOutreach(text: string) {
  return /\b(?:cold[- ]?emails?|outreach|replies|respondents?|direct messages?|dms?|sent dates?|contact (?:details|list|log)|email addresses?|message history|private (?:messages?|drafts?|invitations?)|invitation emails?)\b/i.test(text) ||
    /\b(?:emails?|e-mails?|messages?|invitations?)\b/i.test(text) &&
    /\b(?:sending|send|sent|inquiry|draft|prospects?|recipients?|follow[- ]?up|screenshot|log)\b/i.test(text);
}

export function privateDraft(index: number, total: number) {
  if (index > 0 && index === total - 2) {
    return {
      title: 'Test your invitation from the buyer’s point of view',
      description: 'Read your offer as a potential buyer. Follow the proposed next step yourself. Fix one unclear promise or missing detail before asking anyone to try it.',
      deliverable: 'Write at least 20 words describing the friction and the revision. Omit personal information.',
      why: 'Testing the invitation yourself can reveal where an interested buyer might stop.',
    };
  }
  const last = index > 0 && index === total - 1;
  return {
    title: last ? 'Review your invitation and decide what to test next' : 'Draft a private question for one potential buyer',
    description: last
      ? 'Review your draft against the buyer’s problem. Record anonymous counts only. If nobody responded, revise the offer and describe one change to test next.'
      : 'Choose one buyer role. Write a short invitation describing the problem and asking how they solve it today. Keep it private unless they welcome contact. No reply is required.',
    deliverable: 'Write at least 20 words summarizing the draft and your next decision. Omit names, contact details, links and private correspondence.',
    why: 'A focused question tests the offer without publishing anyone’s personal information.',
  };
}

// No community membership or permission is available in sprint inputs.
export function unverifiedOutreach(text: string) {
  return (
    /\b(?:reddit|subreddits?|discord|slack|facebook|linkedin|communities|community|groups?|forums?|channels?|product hunt|servers?|social media|whatsapp|telegram)\b|\br\/[\w-]+/i.test(
      text,
    ) &&
    /\b(?:posts?|post(?:ing|ed)|publish(?:ing)?|share|send|pitch|promote|promotion|advertise|invite|outreach|comments?|reply|replies|dms?|cross-post|announce|sales copy)\b/i.test(
      text,
    )
  );
}

export function permissionTask(index: number, total: number) {
  const followup = index > 0 && index === total - 1;
  return {
    title: followup
      ? "Review your invitation and choose a next step"
      : "Choose a permitted place to share your offer",
    description: followup
      ? "Review or draft an invitation. If someone requested details, prepare a personal reply. Otherwise revise your opening line and ask one specific question. Check channel rules and keep it private unless the recipient opted in."
      : "Choose a group you can access where your buyers discuss the problem. Read its current rules and confirm that promotion is allowed before posting. If access or permission is unclear, keep a private draft and choose an alternative such as your own website.",
    deliverable: followup
      ? "Write at least 20 words with your revised invitation and the reason for your change. Omit personal details."
      : "Write at least 20 words naming the channel, the permission or restriction you found, and your draft invitation.",
    why: "Your invitation should reach people who welcome it. A private draft lets you continue without waiting for access.",
  };
}
