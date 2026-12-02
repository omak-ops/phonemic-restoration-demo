// Compare both reports with the recording. "Couldn't tell" is a valid response.
export function answerFeedback({kind, heard, actualLocation, placed}) {
  const heardWhole = heard === 'Whole word was there';
  const wordMatches = (kind === 'added') === heardWhole;
  const word = wordMatches ? ['match', 'Matches recording'] : ['different', 'Differs from recording'];
  let location;
  if (placed === "Couldn't tell") location = ['unsure', 'Unsure'];
  else if (placed === actualLocation) location = ['match', 'Correct location'];
  else location = ['different', 'Incorrect location'];
  return {word, location};
}

export function showFeedback(node, [status, label]) {
  node.className = 'answer-feedback ' + status;
  node.textContent = label;
}
