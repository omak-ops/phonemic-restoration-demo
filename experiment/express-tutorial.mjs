// Both examples use the same illustrative hiss at the same position in “baker”.
function spliceExample(title, description, removed) {
  return `<section class="case">
    <h3>${title}</h3>
    <p>${description}</p>
    <div class="tracks" aria-hidden="true">
      <span class="track-title">Hiss</span>
      <div class="timeline">
        <div class="noise-axis"></div>
        <div class="interval"><img src="tutorial-hiss.svg" alt=""></div>
      </div>
      <span class="track-title">Voice</span>
      <div class="timeline voice"><b>ba</b><b class="${removed ? 'cut' : 'kept'}">${removed ? 'cut out' : 'k'}</b><b>er</b></div>
    </div>
  </section>`;
}

export const tutorial = {
  css_classes: ['express-tutorial'],
  stimulus: `<link rel="stylesheet" href="express-tutorial.css">
    <main aria-labelledby="tutorial-title">
      <h1 id="tutorial-title">Listen to the last word</h1>
      <p class="intro">You’ll hear a brief hiss called <strong>static</strong>. A <strong>splice</strong> is a short edit to the recording at one speech sound.</p>
      <figure>
        <figcaption><span class="sample" aria-hidden="true">ba<mark>k</mark>er</span>
          <p>In both examples, the hiss lines up with the <strong>/k/</strong> in the middle of “baker.”</p></figcaption>
        <div class="contrast">
          ${spliceExample('Static over a sound', 'The speaker’s /k/ is still in the recording. The hiss plays over it.', false)}
          ${spliceExample('Static replaces a sound', 'The /k/ has been cut out. Only the hiss plays during that part of the word.', true)}
        </div>
      </figure>
      <h2>After each clip, make two choices</h2>
      <div class="questions">
        <section class="question"><span class="num">1</span><div>
          <h3>Did the last word sound complete to you?</h3>
          <p>You might recognize the word either way. Go by what you heard.</p>
          <div class="options"><span>Whole word was there</span><span>A sound was replaced</span></div>
        </div></section>
        <section class="question"><span class="num">2</span><div>
          <h3>Where in the last word did you hear the hiss?</h3>
          <p>In both pictures, you’d choose <strong>Middle</strong>. If you can’t place the hiss, choose <strong>Couldn't tell</strong>.</p>
          <div class="options"><span>Beginning</span><span>Middle</span><span>End</span><span>Couldn't tell</span></div>
        </div></section>
      </div>
      <footer><p>First, try two practice clips with feedback.</p></footer>
    </main>`,
  on_load() {
    // Keep jsPsych's actual response button, including its keyboard and data handling.
    document.querySelector('.express-tutorial footer').append(document.getElementById('jspsych-html-button-response-btngroup'));
  }
};
