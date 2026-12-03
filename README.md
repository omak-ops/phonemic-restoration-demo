# Phonemic Restoration Listening Study

Can a word sound whole when one of its sounds is gone? Put on headphones and try the eight-second sample before opening the answer key.

**[Play the two-sentence sample](https://omak-ops.github.io/phonemic-restoration-demo/#sample)** · **[Take the full browser study](https://omak-ops.github.io/phonemic-restoration-demo/experiment/)** · **[Download the project ZIP](https://github.com/omak-ops/phonemic-restoration-demo/archive/refs/heads/main.zip)**

## What the test is

Each clip ends with a target word. In one version, a brief hiss replaces a consonant. In the other, the consonant stays in the recording and the hiss plays over it. After each clip, you answer two questions.

1. **Did the last word sound complete?** You may recognize the word either way. Report how it sounded to you.
2. **Where did you hear the hiss?** Choose the beginning, middle, or end of the last word, or “Couldn't tell.”

## What the test demonstrates

**Phonemic restoration** happens when a listener hears speech as continuous even though part of the recorded speech is missing. The sounds around the interruption and the words leading up to it can give you enough information to hear the expected word. [Warren’s original listening experiment (1970)](https://pubmed.ncbi.nlm.nih.gov/5409744/)

The intact-sound clips give you a comparison. If you report a whole word in both recordings, the two edits sounded alike to you on that question. Your location answer shows whether you could pinpoint the hiss even when the word sounded whole. Express graphs how often the word sounded whole in each condition. A single run illustrates one listener’s experience. The full study compares many trials to ask whether sentence or list context and the position of the interruption affect those judgments.

## Sample WAV and answer key

[Play or download the sample WAV](https://omak-ops.github.io/phonemic-restoration-demo/listening-sample.wav). The file contains two spoken sentences separated by a short pause. Listen for the final word in each sentence. **8.23 seconds · mono · 24 kHz PCM.**

<details>
<summary><strong>Reveal the two sound edits after listening</strong></summary>

| Order in the WAV | Last word | What was in the recording |
| --- | --- | --- |
| First sentence, the archer | tar**g**et | Static **replaced** the middle /g/, the hard sound at the start of “go.” If *target* sounded whole to you, compare that impression with the missing /g/. |
| Second sentence, the king | goble**t** | Static played **over** the final /t/. The speaker’s /t/ was still in the recording underneath the hiss. |

</details>

## Choose a version of the test

| Version | What you do | What you get |
| --- | --- | --- |
| **Audio sample** | Listen to two sentences in your browser. | An answer key to compare with your first impression. |
| **Express classroom demo** | Use the desktop app for a sound check, a visual tutorial, two practice clips and seven test clips. Allow about three minutes. | A graph of whole-word judgments and a table comparing both answers with each recording. The Mac saves completed answer pairs under a case-sensitive username. |
| **Full study** | Listen to six practice clips, then 36 test clips and four silent-gap checks. Allow about ten minutes. | In the browser, a completed run downloads a CSV. The desktop app also supports local session management and export. The study uses 18 lists to vary which recording of each word a listener receives. |

## How to set it up on your own computer

### Play the sample offline

Download [listening-sample.wav](https://omak-ops.github.io/phonemic-restoration-demo/listening-sample.wav) and open it in your audio player. The sample works by itself.

### Run the full study in a browser

The [hosted browser study](https://omak-ops.github.io/phonemic-restoration-demo/experiment/) opens directly in Chrome. Follow these steps for a local copy that also works offline.

1. Download the **project ZIP** from the top of this page, extract it, and open a terminal in the extracted project folder (the folder containing this README). On a Mac, you can type `cd ` in Terminal, drag the folder into the window, and press Return. You’ll need [Python 3](https://www.python.org/downloads/).
2. On **macOS or Linux**, run the command below. On **Windows**, use `py -3` in place of `python3`.

   ```sh
   python3 -m http.server 8000 --bind 127.0.0.1 --directory experiment
   ```

3. Open [the study on your computer](http://127.0.0.1:8000/?list=1) in Chrome. Put on headphones, complete the sound check, and choose **Finish** at the end to download your CSV. Keep the terminal open while listening. Press **Ctrl+C** there when finished.

### Run the Express desktop app on a Mac

1. Extract the **project ZIP**. Install the [Node.js LTS installer](https://nodejs.org/en/download) with npm (Node 22.12 or later). In Terminal, run `xcode-select --install` if the Apple Command Line Tools are missing.
2. Open Terminal in the extracted project folder and run these commands. Keep internet access on for the first launch so npm and Electron can download the app’s dependencies.

   ```sh
   cd desktop
   npm ci
   npm start
   ```

3. In **Session setup**, enter an **Express username** and choose **Express demo · 3 min**. A single Mac and headphones are enough. For another run, open Terminal in the same `desktop` folder and run `npm start` again. After the first setup, the study and audio work offline.

### Show Express to a class

Keep the participant’s window on the Mac. Connect a projector or iPad as an **extended display** in macOS Displays, then select that screen under **Class display**. For an iPad already connected with Sidecar, choose **Use connected iPad**. After the participant has answered both questions, the class sees the word, the affected sound, the static interval and both choices. At the end, both screens show the results graph and the color-coded answers in playback order. The class display keeps the username private. [Apple’s Sidecar setup guide](https://support.apple.com/en-us/102597)
