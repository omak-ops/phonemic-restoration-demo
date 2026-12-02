// ---- Edit these before you run the study --------------------------------
window.CONFIG = {
  // 12-character ID from https://pipe.jspsych.org (leave "" to download a CSV
  // on the participant's device instead - fine for piloting, awkward for class).
  DATAPIPE_ID: "",

  // true = DataPipe hands out lists 1..18 in rotation so they stay balanced
  // (turn on "condition assignment" with 18 conditions in the DataPipe dashboard).
  // false, or no DATAPIPE_ID = random list (unbalanced; prefer handing out ?list=N links).
  // ?list=N in the URL always wins.
  USE_DATAPIPE_CONDITIONS: true,

  // Contact shown on the consent/info screen.
  RESEARCHER: "Oliver (class project)",
};
