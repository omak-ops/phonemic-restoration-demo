/* Phonemic restoration study - jsPsych 8 timeline.
 * URL options:  ?list=1..18   force a counterbalancing list
 *               ?simulate     run jsPsych.simulate() (no data sent to DataPipe)
 */
(async function () {
  const desktop = window.labBridge;
  const C = desktop ? { ...window.CONFIG, DATAPIPE_ID: "", USE_DATAPIPE_CONDITIONS: false } : window.CONFIG || {};
  function retrySave(error) {
    const message = "The study could not save on this laptop. Please call the researcher.";
    if (window.confirm(message + "\n\n" + error.message + "\n\nRetry saving?")) return;
    document.body.textContent = message + " Use Ctrl/Cmd+Shift+E to stop this session.";
    throw error;
  }
  const M = window.MANIFEST;
  if (!M) {
    document.body.innerHTML =
      "<p style='font-family:sans-serif;padding:2em'>No stimuli found. Run <code>python3 tools/make_stimuli.py</code> first.</p>";
    return;
  }
  const expressCells = M.express_cells ?? [
    ["sentence", "mid", "replaced"], ["category", "init", "added"],
    ["unrelated", "fin", "replaced"], ["sentence", "fin", "added"]
  ];
  const params = new URLSearchParams(location.search);
  const SIMULATE = params.has("simulate");

  // ---------------------------------------------------------- list assignment
  let list; // 0-based
  if (params.has("list")) {
    list = Math.min(Math.max(parseInt(params.get("list"), 10) || 1, 1), M.n_lists) - 1;
  } else if (C.DATAPIPE_ID && C.USE_DATAPIPE_CONDITIONS && !SIMULATE) {
    try {
      list = (await jsPsychExtensionPipe.getCondition(C.DATAPIPE_ID)) % M.n_lists;
    } catch (err) {
      document.body.innerHTML = "<p style='padding:2em'>The study could not start. Please tell the researcher.</p>";
      throw err;
    }
  } else {
    list = Math.floor(Math.random() * M.n_lists);
  }

  let subject_id = "";
  let expressDemo = false;
  let classDisplay = false;
  const extensions = C.DATAPIPE_ID
    ? [{ type: jsPsychExtensionPipe,
         params: { experiment_id: C.DATAPIPE_ID, filename: () => `${subject_id}.csv`, enabled: !SIMULATE } }]
    : [];

  const jsPsych = initJsPsych({
    show_progress_bar: true,
    auto_update_progress_bar: true,
    extensions,
    ...(desktop && {
      on_data_update: (row) => {
        for (;;) {
          try { desktop.appendTrial(row); return; }
          catch (error) { retrySave(error); }
        }
      }
    }),
    on_finish: async () => {
      if (desktop) {
        for (;;) {
          try { await desktop.finish(jsPsych.data.get().csv()); return; }
          catch (error) { retrySave(error); }
        }
      }
      if (!C.DATAPIPE_ID && !SIMULATE) {
        jsPsych.data.get().localSave("csv", `${subject_id}.csv`);
        document.body.innerHTML =
          "<p style='padding:2em;font-family:sans-serif'>Done - a CSV file was downloaded. Please send it to the researcher. Thank you!</p>";
      }
    },
  });
  subject_id = jsPsych.randomization.randomID(10);
  if (desktop) {
    try {
      const info = await desktop.begin(subject_id, expressCells.length);
      subject_id = info.id;
      expressDemo = info.mode === "express";
      classDisplay = info.projecting === true;
      jsPsych.data.addProperties({ participant_code: info.participantCode, app_version: info.appVersion,
        session_start_iso: info.start, simulated_run: info.simulated });
    } catch (error) {
      document.body.textContent = "Please call the researcher. " + error.message + " Use Ctrl/Cmd+Shift+E to return to setup.";
      return;
    }
  }
  jsPsych.data.addProperties({ subject_id, list: list + 1, user_agent: navigator.userAgent });

  const A = (f) => "stimuli/" + (expressDemo ? (M.express_audio?.[f] ?? f) : f);
  const main = M.lists[list];
  const allFiles = [M.soundcheck.file, ...M.practice.map((t) => t.file), ...M.catch.map((t) => t.file), ...main.map((t) => t.file)];

  // ---------------------------------------------------------- screens
  const welcome = {
    type: jsPsychHtmlButtonResponse,
    stimulus: `<h2>Listening study</h2>
      <p>You will hear short recordings of words and sentences and answer two quick questions after each one.
      It takes about 10 minutes. Participation is voluntary; you can stop at any time.
      Your answers are anonymous and are only used for a class project.
      If you are under 18, please take part only if your teacher/parent has said it is OK.</p>
      <p class="small">Questions: ${C.RESEARCHER || "the researcher"}</p>`,
    choices: ["I agree, continue"],
    data: { task: "consent" },
  };

  const setup = {
    type: jsPsychHtmlButtonResponse,
    stimulus: `<h3>Before we start</h3>
      <ul style="text-align:left">
        <li><b>Put on headphones or earbuds.</b> Please do not use laptop speakers.</li>
        <li>Sit somewhere quiet.</li>
        <li>On an iPhone, flip the <b>silent switch off</b> (otherwise you hear nothing).</li>
        <li>Each recording plays <b>once</b>, so listen carefully.</li>
      </ul>`,
    choices: ["My headphones are on"],
    data: { task: "setup" },
  };

  const preload = {
    type: jsPsychPreload,
    audio: allFiles.map(A),
    show_detailed_errors: true,
    message: "<p>Loading sounds...</p>",
  };

  let soundcheckTries = 0;
  let scChoices = [];
  const soundcheckTrial = {
    type: jsPsychAudioButtonResponse,
    stimulus: A(M.soundcheck.file),
    prompt: "<p>Sound check: set a comfortable volume. Which word did you hear?</p>",
    choices: () => (scChoices = jsPsych.randomization.shuffle([M.soundcheck.answer, ...M.soundcheck.foils])),
    response_allowed_while_playing: false,
    data: { task: "soundcheck" },
    on_finish: (d) => {
      soundcheckTries++;
      d.choice_label = d.response === null ? null : scChoices[d.response];
      d.soundcheck_correct = SIMULATE || d.choice_label === M.soundcheck.answer;
    },
  };
  const soundcheckFeedback = {
    type: jsPsychHtmlButtonResponse,
    stimulus: () => {
      const last = jsPsych.data.get().filter({ task: "soundcheck" }).last(1).values()[0];
      return last.soundcheck_correct
        ? "<p>Great - you're all set.</p>"
        : "<p>That wasn't the word. Check your volume / headphones and try again.</p>";
    },
    choices: ["Continue"],
    data: { task: "soundcheck_feedback" },
  };
  const soundcheck = {
    timeline: [soundcheckTrial, soundcheckFeedback],
    loop_function: (data) => {
      const last = data.filter({ task: "soundcheck" }).last(1).values()[0];
      return !last.soundcheck_correct && soundcheckTries < 3;
    },
  };

  const instructions = {
    type: jsPsychHtmlButtonResponse,
    stimulus: `<h3>What to do</h3>
      <p>Each recording ends with a <b>target word</b> (the <b>last</b> word you hear).
      Somewhere in that last word there is a short burst of <b>static</b> (a radio-like hiss) or a short gap.</p>
      <p>On some recordings the static is just played <b>on top of</b> the word, and every sound of the word
      is <b>still there</b> underneath it. On others, one sound of the word has been <b>cut out</b> and the static
      plays in its place. About half are each kind.</p>
      <p>After each recording you will answer:</p>
      <ol style="text-align:left">
        <li><b>Was the whole word still there under the static, or was a sound replaced?</b></li>
        <li><b>Where in the last word was the static or gap?</b> (beginning, middle or end)</li>
      </ol>
      <p>Go with your first impression. There are 6 practice items first, and they tell you the right answer.</p>`,
    choices: ["Start practice"],
    data: { task: "instructions" },
  };

  function trialPair(t, phase) {
    const meta = { phase, item: t.item, target: t.target, context: t.context, position: t.position,
                   type: t.type, file: t.file, seg_dur_ms: t.seg_dur_ms, seg_rms_db: t.seg_rms_db,
                   noise_minus_seg_db: t.noise_minus_seg_db, noise_rms_db: t.noise_rms_db, compound: t.compound ?? null };
    const q1 = {
      type: jsPsychAudioButtonResponse,
      stimulus: A(t.file),
      prompt: "<p>In the <b>last word</b>: was the whole word still there under the static, or was a sound replaced?</p>",
      choices: ["Whole word was there", "A sound was replaced"],
      response_allowed_while_playing: false,
      data: { task: "complete_q", ...meta },
      on_finish: (d) => { d.said_complete = d.response === 0; },
    };
    const q2 = {
      type: jsPsychHtmlButtonResponse,
      stimulus: "<p>Where in the <b>last word</b> was the static or gap?</p>",
      choices: ["Beginning", "Middle", "End", "Couldn't tell"],
      data: { task: "location_q", ...meta },
      on_finish: (d) => {
        const prev = jsPsych.data.get().filter({ task: "complete_q" }).last(1).values()[0];
        const map = ["init", "mid", "fin", "unsure"];
        d.said_complete = prev.response === 0;
        d.rt_complete = prev.rt;
        d.loc_response = map[d.response] ?? "none";
        d.loc_correct = d.loc_response === t.position;
      },
    };
    if (phase !== "practice") return [q1, q2];
    const where = { init: "beginning", mid: "middle", fin: "end" }[t.position];
    const truth = t.type === "added"
      ? `the whole word <b>was still there</b> - the static was only played on top of it`
      : t.type === "silence"
        ? `a sound <b>was cut out</b> and left as a silent gap`
        : `a sound <b>was cut out</b> and replaced by the static`;
    const fb = {
      type: jsPsychHtmlButtonResponse,
      stimulus: () => {
        const prev = jsPsych.data.get().filter({ task: "location_q" }).last(1).values()[0];
        const right = (t.type === "added") === prev.said_complete;
        return `<p>${right ? "Correct!" : "Not quite."} The word was <b>"${t.target}"</b>: ${truth}, at the <b>${where}</b>.</p>`;
      },
      choices: ["Next"],
      data: { task: "practice_feedback" },
    };
    return [q1, q2, fb];
  }

  const practice = { timeline: M.practice.flatMap((t) => trialPair(t, "practice")) };

  const mainIntro = {
    type: jsPsychHtmlButtonResponse,
    stimulus: "<p>Practice done. The main part has about 40 recordings. Remember: answer about the <b>last word</b>.</p>",
    choices: ["Begin"],
    data: { task: "main_intro" },
  };

  const order = jsPsych.randomization.shuffle([
    ...main.map((t) => ({ t, phase: "main" })),
    ...M.catch.map((t) => ({ t, phase: "catch" })),
  ]);
  const mainBlock = { timeline: order.flatMap(({ t, phase }) => trialPair(t, phase)) };

  const debrief_q = {
    type: jsPsychSurveyMultiChoice,
    preamble: "<p>Almost done - a few quick questions.</p>",
    questions: [
      { name: "age_group", prompt: "How old are you?", options: ["Under 18", "18-24", "25 or older"], required: true },
      { name: "audio_device", prompt: "What did you listen with?", options: ["Headphones / earbuds", "Laptop or phone speakers", "Other"], required: true },
      { name: "english", prompt: "Is English your first language?", options: ["Yes", "No", "Bilingual from childhood"], required: true },
      { name: "hearing", prompt: "Do you have any known hearing difficulty?", options: ["No", "Yes", "Prefer not to say"], required: true },
      { name: "knew_effect", prompt: "Before today, had you heard of the 'phonemic restoration' illusion?", options: ["No", "Yes", "Not sure"], required: true },
    ],
    data: { task: "debrief_survey" },
  };

  const debrief = {
    type: jsPsychHtmlButtonResponse,
    stimulus: `<h3>Thank you!</h3>
      <p>This study tests <b>phonemic restoration</b>: when a speech sound is replaced by static, the brain often
      "fills it in", so the word still sounds complete. We are testing whether this happens more when the
      sentence makes the word predictable, and when the missing sound comes later in the word.</p>
      <p>Please don't tell classmates who haven't taken part yet.</p>`,
    choices: ["Finish"],
    data: { task: "debrief" },
  };

  async function expressTimeline() {
    const { tutorial } = await import('./express-tutorial.mjs');
    const examples = ["added", "replaced"].map(type => M.practice.find(t => t.type === type));
    const clips = expressCells.map(([context, position, type]) =>
      main.find(t => t.context === context && t.position === position && t.type === type));
    const demoWelcome = {
      ...welcome,
      stimulus: `<h2>Express listening demo</h2>
        <p>Put on headphones. After a sound check, you’ll hear two practice recordings and ${clips.length} test recordings.
        Listen to the last word in each one.</p>
        <p>Taking part is voluntary. You can stop at any time. After you answer both questions for a clip,
        your answers are saved on this Mac under your Express username.
        ${classDisplay ? "After you answer both questions, the class display will show the word and both of your choices." : ""}
        If you are under 18, take part only if your teacher or parent has said it is OK.</p>`,
      choices: ["I agree · my headphones are on"]
    };
    const demoInstructions = { ...instructions, ...tutorial };
    const results = {
      type: jsPsychHtmlButtonResponse,
      stimulus: `<h2>Your demo results</h2><div id="current-report"></div>
        <p>Hearing a word as complete even when a sound is missing is called <b>phonemic restoration</b>.</p>`,
      on_load: async () => {
        const container = document.getElementById('current-report');
        try {
          const [{ renderExpressReport }, attempt] = await Promise.all([
            import('./express-report.mjs'), desktop.expressRecap()
          ]);
          renderExpressReport(container, [attempt]);
        } catch (error) {
          container.textContent = 'Could not display this recap. Open Express results from setup to view the saved answers. ' + error.message;
        }
      },
      choices: ["Back to setup"],
      data: { task: "demo_results" }
    };
    return [
      demoWelcome, { ...preload, audio: [M.soundcheck, ...examples, ...clips].map(t => A(t.file)) },
      soundcheck, demoInstructions, ...examples.flatMap(t => trialPair(t, "practice")),
      { ...mainIntro, stimulus: `<p>Now listen to ${clips.length} recordings and answer the same two questions.</p>` },
      ...jsPsych.randomization.shuffle(clips).flatMap(t => trialPair(t, "main")), results
    ];
  }

  const timeline = expressDemo ? await expressTimeline() :
    [welcome, setup, preload, soundcheck, instructions, practice, mainIntro, mainBlock, debrief_q, debrief];

  if (SIMULATE) {
    window.__jsPsych = jsPsych;
    await jsPsych.simulate(timeline, params.get("simulate") === "visual" ? "visual" : "data-only");
  } else {
    await jsPsych.run(timeline);
  }
})();
