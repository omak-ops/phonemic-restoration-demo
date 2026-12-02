// Word-relative milliseconds measured by differencing each mastered WAV with its clean take.
const kingIntervals = {
  '15_goblet_sentence_mid_replaced.wav': [226.583, 70.875],
  '15_goblet_sentence_fin_added.wav': [432.542, 119.875]
};

module.exports = row => kingIntervals[row.file] || [row.seg_start_ms, row.seg_dur_ms];
