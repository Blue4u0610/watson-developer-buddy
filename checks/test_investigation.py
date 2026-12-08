import json

import pytest
from watson import investigation as w


def action(name, case="calculator", **extra):
    return json.dumps(dict(action=name, reason="Check the case evidence.", case_id=case, **extra))


@pytest.mark.parametrize("case,expected", [("calculator", "failed"), ("task_counter", "passed"), ("average", "failed")])
def test_round_trip(case, expected):
    observations = {}

    def decide(messages):
        payload = json.loads(messages[-1]["content"])
        if "tool" not in payload:
            return action("run_checks", case)
        observations[payload["tool"]] = payload["observation"]
        if payload["tool"] == "run_checks":
            assert payload["observed_status"] == expected
            return action("inspect_case", case)
        report = dict.fromkeys(w.REPORT_FIELDS, "fixture")
        report.update(status=expected, requirement=observations["inspect_case"]["requirements"][0],
                      excerpt=observations["run_checks"]["output"].strip().splitlines()[-1])
        return action("final", case, report=report)

    run = w.investigate(case, "Explain", decide, provider="test double", model="scripted")
    assert (run["status"], run["tool_calls"], run["model_calls"]) == ("complete", 2, 3)


@pytest.mark.parametrize("decision", ["bad JSON", action("final"), action("run_checks", "average"), action("unknown")])
def test_rejected_decisions_cannot_finish_or_run_tools(decision):
    run = w.investigate("calculator", "Explain", lambda _: decision, provider="test", model="test")
    assert run["model_calls"] == 5 and run["tool_calls"] == 0 and run["report"] is None


def test_tool_limit():
    run = w.investigate("calculator", "Explain", lambda _: action("inspect_case"), provider="test", model="test")
    assert run["tool_calls"] == 4 and run["status"] == "incomplete"


def test_false_evidence_rejected():
    evidence = {"inspect_case": {"requirements": ["given rule"]},
                "run_checks": {"exit_code": 0, "output": "3 passed"}}
    report = dict.fromkeys(w.REPORT_FIELDS, "fixture")
    report.update(status="passed", requirement="given rule", excerpt="invented output")
    with pytest.raises(ValueError, match="excerpt"):
        w.validate_report(report, evidence)


def test_broken_test_tool_is_inconclusive(monkeypatch):
    monkeypatch.setitem(w.TOOLS, "run_checks", lambda _: {"exit_code": 1, "output": "No module named pytest"})
    run = w.investigate("calculator", "Explain", lambda _: action("run_checks"), provider="test", model="test")
    assert run["status"] == "incomplete" and run["report"] is None
    assert run["tool_calls"] == 1 and run["model_calls"] == 1


def test_both_selected_tools_use_one_decision_and_both_observations_reach_model():
    investigation = w.Investigation("calculator", "Check division", "test", "scripted")
    assert not investigation.advance(lambda _: action(["inspect_case", "run_checks"]))
    run = investigation.run
    assert (run["model_calls"], run["tool_calls"]) == (1, 2)
    observations = [json.loads(m["content"]) for m in investigation.messages[-2:]]
    assert [item["tool"] for item in observations] == ["inspect_case", "run_checks"]
    assert observations[-1]["observed_status"] == "failed"
    for _ in range(2):
        investigation.advance(lambda _: action("inspect_case"))
    investigation.advance(lambda _: action(["inspect_case", "run_checks"]))
    assert run["tool_calls"] == 4
    assert run["trace"][-1]["action"] == "rejected"
