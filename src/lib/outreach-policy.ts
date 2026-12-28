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
