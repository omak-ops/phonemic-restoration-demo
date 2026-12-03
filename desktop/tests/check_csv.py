"""Validate a completed jsPsych export without changing it."""
import collections
import csv
import json
import pathlib
import sys

columns = """task stimulus rt response trial_type trial_index time_elapsed subject_id list user_agent
choice_label soundcheck_correct phase item target context position type file seg_dur_ms seg_rms_db
noise_minus_seg_db noise_rms_db compound said_complete rt_complete loc_response loc_correct""".split()
for path in map(pathlib.Path, sys.argv[1:]):
    with path.open(newline="") as handle:
        reader = csv.DictReader(handle)
        assert set(columns) <= set(reader.fieldnames), (path, reader.fieldnames)
        rows = list(reader)
    tasks = collections.Counter(r["task"] for r in rows)
    # Older exports include the welcome screen. Each sound-check retry adds a pair.
    assert rows[0]["task"] in {"setup", "consent"}
    assert tasks["consent"] == int(rows[0]["task"] == "consent")
    assert rows[tasks["consent"]]["task"] == "setup"
    assert 1 <= tasks["soundcheck"] == tasks["soundcheck_feedback"] <= 3
    assert len(rows) == 106 + tasks["consent"] + 2 * (tasks["soundcheck"] - 1)
    assert [int(r["trial_index"]) for r in rows] == list(range(len(rows)))
    assert len({r["subject_id"] for r in rows}) == 1
    assert len({r["list"] for r in rows}) == 1
    assert (tasks["complete_q"], tasks["location_q"], tasks["practice_feedback"]) == (46, 46, 6)
    phases = collections.Counter(r["phase"] for r in rows if r["task"] == "location_q")
    assert phases == {"main": 36, "practice": 6, "catch": 4}
    survey = next(r for r in rows if r["task"] == "debrief_survey")
    assert len(json.loads(survey["response"])) == 5
print(f"Validated the study columns, trial sequence, and all 46 response pairs in {len(sys.argv) - 1} completed CSVs.")
