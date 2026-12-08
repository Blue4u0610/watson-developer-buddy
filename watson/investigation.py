"""Bounded, evidence-based investigations; independent of the presentation layer."""
import json
import re
from datetime import datetime, timezone
from uuid import uuid4

from tools import CASES, ROOT, TOOL_DESCRIPTIONS, inspect_case, run_checks

TOOLS = {"inspect_case": inspect_case, "run_checks": run_checks}
MAX_CALLS, MAX_TOOLS = 5, 4
REPORT_FIELDS = ("overview", "status", "requirement", "excerpt", "hint", "explanation", "next_step", "limitation")


def classify(checks):
    output = checks.get("output", "")
    code = checks.get("exit_code")
    if code == 0 and re.search(r"\b[1-9]\d* passed\b", output):
        return "passed"
    if code == 1 and re.search(r"(?m)^FAILED ", output) and re.search(r"\b[1-9]\d* failed\b", output):
        return "failed"
    return "tool_error"


def validate_report(report, evidence):
    if not all(name in evidence for name in TOOLS):
        raise ValueError("Obtain observations from both tools before returning a report.")
    if not isinstance(report, dict) or not all(
        isinstance(report.get(k), str) and report[k].strip() for k in REPORT_FIELDS
    ):
        raise ValueError("Supply every report field as nonempty text.")
    checks = evidence["run_checks"]
    if report["status"] != classify(checks):
        raise ValueError("Correct the status using the observed test result.")
    if report["requirement"] not in evidence["inspect_case"]["requirements"]:
        raise ValueError("Copy one complete written requirement exactly.")
    if report["excerpt"] not in checks["output"]:
        raise ValueError("Copy a contiguous excerpt from the observed pytest output.")


class ServiceUnavailable(Exception):
    """A provider failure with a public-safe description."""


class Investigation:
    """Advance one model decision at a time so each observation can reach the desk."""

    def __init__(self, case_id, question, provider, model):
        if case_id not in CASES or not isinstance(question, str) or not 0 < len(question.strip()) <= 2000:
            raise ValueError("Choose a bundled case and enter a question of 1–2000 characters.")
        self.run = dict(id=str(uuid4()), created_at=datetime.now(timezone.utc).isoformat(),
                   case_id=case_id, question=question, provider=provider, model=model,
                   status="incomplete", model_calls=0, tool_calls=0, trace=[], report=None)
        self.evidence = {}

        self.messages = [
            {"role": "system", "content": (ROOT / "system_prompt.txt").read_text()},
            {"role": "user", "content": json.dumps(dict(case_id=case_id, question=question,
             tools=TOOL_DESCRIPTIONS, max_model_calls=MAX_CALLS, max_tool_calls=MAX_TOOLS))},
        ]

    def record(self, action, **details):
        self.run["trace"].append(dict(action=action, **details))

    def advance(self, decide):
        """Return True once a report or terminal error is available."""
        run = self.run
        if run["status"] != "complete" and "error" not in run:
            self._step(decide)
            if run["model_calls"] >= MAX_CALLS and run["status"] != "complete":
                run.setdefault("error", "Model-call limit reached before a supported report was available.")
        return run["status"] == "complete" or "error" in run

    def _step(self, decide):
        run = self.run
        run["model_calls"] += 1
        try:
            raw = decide(self.messages)
        except ServiceUnavailable as exc:
            run["error"] = str(exc)
            return
        self.messages.append({"role": "assistant", "content": raw})
        try:
            action = json.loads(raw)
            if not isinstance(action, dict) or action.get("case_id") != run["case_id"]:
                raise ValueError("Use the currently selected case ID.")
            name, reason = action.get("action"), action.get("reason")
            if not isinstance(reason, str) or not reason.strip():
                raise ValueError("Include a brief reason for the action.")
            if name == "final":
                validate_report(action.get("report"), self.evidence)
                run.update(status="complete", report=action["report"])
                self.record("final", reason=reason)
                return
            names = name if isinstance(name, list) else [name]
            if not names or any(not isinstance(n, str) or n not in TOOLS for n in names):
                raise ValueError("Select inspect_case, run_checks or final.")
            if len(set(names)) != len(names):
                raise ValueError("Request each tool once per decision.")
            if run["tool_calls"] + len(names) > MAX_TOOLS:
                raise ValueError("Tool budget exhausted. Use existing observations if sufficient.")
        except ValueError as exc:
            message = str(exc)
            self.record("rejected", reason=message)
            self.messages.append({"role": "user", "content": message})
            return
        for tool in names:
            self._observe(tool, reason)
            if "error" in run:
                break

    def _observe(self, name, reason):
        run = self.run
        run["tool_calls"] += 1
        try:
            observation = TOOLS[name](run["case_id"])
        except (OSError, ValueError) as exc:
            self.record(name, reason=reason, observation={"tool_error": type(exc).__name__})
            run["error"] = "The classroom tool could not read or execute this case."
            return
        self.evidence[name] = observation
        self.record(name, reason=reason, observation=observation)
        feedback = dict(tool=name, observation=observation, holmes_request=run["question"])
        if name == "run_checks":
            feedback["observed_status"] = classify(observation)
            if feedback["observed_status"] == "tool_error":
                run["error"] = "The test tool did not return a usable verdict. Inspect the captured output."
                return
        self.messages.append({"role": "user", "content": json.dumps(feedback, ensure_ascii=False)})


def investigate(case_id, question, decide, *, provider, model, on_event=lambda event: None):
    investigation = Investigation(case_id, question, provider, model)
    trace = investigation.run["trace"]
    while True:
        before = len(trace)
        finished = investigation.advance(decide)
        for event in trace[before:]:
            on_event(event)
        if finished:
            return investigation.run
