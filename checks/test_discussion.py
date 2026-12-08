import json

import pytest

from watson.discussion import discuss, explain_case, replies_left, validate_round_limit
from watson.investigation import ServiceUnavailable


@pytest.fixture
def case_run():
    return dict(case_id="task_counter", question="Investigate", status="complete", model_calls=3,
                trace=[dict(action="run_checks", observation=dict(output="3 passed in 0.03s")),
                       dict(action="inspect_case", observation=dict(requirements=["Count done tasks."]))])


def test_custom_two_round_limit(case_run):
    case_run["round_limit"] = 2
    def respond(messages):
        assert messages[-1] == {"role": "user", "content": "These checks passed."}
        data = json.loads(messages[1]["content"])
        assert data["case_id"] == "task_counter"
        assert data["evidence"]["run_checks"]["output"] == "3 passed in 0.03s"
        return json.dumps(dict(excerpt="3 passed", feedback="The supplied checks support that."))

    for _ in range(2):
        assert "feedback" in discuss(case_run, "These checks passed.", respond)
    with pytest.raises(ValueError, match="limit"):
        discuss(case_run, "Does it always work?", respond)
    assert case_run["model_calls"] == 5
    assert len(case_run["discussion"]) == 2


@pytest.mark.parametrize("response", ["not JSON", '{"assessment":"supported","question":"","excerpt":"4 passed","feedback":"Good."}'])
def test_failed_feedback_preserves_investigation(case_run, response):
    assert "error" in discuss(case_run, "All inputs work", lambda _: response)
    assert case_run["model_calls"] == 4 and case_run["status"] == "complete"


def test_unavailable_consumes_one_attempt_and_keeps_note(case_run):
    def unavailable(_):
        raise ServiceUnavailable("Unavailable")
    turn = discuss(case_run, "The tests passed.", unavailable)
    assert turn == {"deduction": "The tests passed.", "error": "Unavailable"}
    assert case_run["model_calls"] == 4


def test_empty_note_is_free(case_run):
    with pytest.raises(ValueError):
        discuss(case_run, "  ", lambda _: pytest.fail("Unexpected model call"))
    assert case_run["model_calls"] == 3


def test_mixed_language_question_keeps_requested_reply_language(case_run):
    def respond(messages):
        assert "main language of their question" in messages[0]["content"]
        return '{"feedback":"It means empty list."}'
    turn = discuss(case_run, "What does 空列表 mean? Answer in English.", respond)
    assert turn["feedback"] == "It means empty list."


def test_notebook_turns_leave_model_budget_intact(case_run):
    from watson.discussion import save_notebook_turn
    case_run.update(report=dict(excerpt="3 passed", requirement="Count done tasks.", limitation="Three cases only."),
                    model_calls=5)
    for _ in range(7):
        save_notebook_turn(case_run, "Only the supplied inputs were checked.")
    assert case_run["model_calls"] == 5
    assert all(turn["kind"] == "notebook" for turn in case_run["discussion"])
    assert case_run["discussion"][0] == {"kind": "notebook", "deduction": "Only the supplied inputs were checked."}

def test_correction_is_a_new_turn_and_can_be_answered_without_grading_or_quizzing(case_run):
    case_run["report"] = {"hint": "Look at the mixed list."}
    case_run["discussion"] = [
        {"deduction": "All three were finished.", "feedback": "Check the middle item.", "question": "What is its flag?"},
        {"kind": "notebook", "deduction": "Private notes."},
    ]

    def respond(messages):
        assert [m["content"] for m in messages[2:]] == [
            "Look at the mixed list.", "All three were finished.", "Check the middle item.\nWhat is its flag?",
            "I meant what does the flag mean?",
        ]
        assert [m["role"] for m in messages[2:]] == ["assistant", "user", "assistant", "user"]
        return json.dumps({"feedback": "It tells you whether this task is finished.", "excerpt": ""})

    reply = discuss(case_run, "I meant what does the flag mean?", respond)
    assert reply["feedback"] == "It tells you whether this task is finished."
    assert not reply.get("question") and not reply["excerpt"]


def test_requested_numeric_reply_is_valid_for_a_chinese_message(case_run):
    answer = json.dumps({"feedback": "3", "excerpt": "3 passed"})
    turn = discuss(case_run, "共有多少项通过？只回数字。", lambda _: answer)
    assert turn["feedback"] == "3"

def test_default_allows_five_replies_after_full_investigation(case_run):
    from watson.discussion import save_notebook_turn
    case_run.update(model_calls=5, report={"hint": "Read the counts."})
    save_notebook_turn(case_run, "A note to myself.")
    discuss(case_run, "What happened?", lambda _: "invalid")
    assert replies_left(case_run) == 5
    for remaining in range(4, -1, -1):
        discuss(case_run, "How many?", lambda _: json.dumps({"feedback": "3", "excerpt": "3 passed"}))
        assert replies_left(case_run) == remaining
    with pytest.raises(ValueError, match="limit"):
        discuss(case_run, "One more?", lambda _: pytest.fail("Unexpected sixth reply"))
    assert case_run["model_calls"] == 11


def test_follow_up_selects_the_original_evidence_line(case_run):
    def respond(messages):
        assert json.loads(messages[1]["content"])["pytest_lines"]["1"] == "3 passed in 0.03s"
        return '{"feedback":"Three tests passed.","evidence_line":1}'
    turn = discuss(case_run, "How many?", respond)
    assert turn["excerpt"] == "3 passed in 0.03s"


def test_missing_evidence_line_gives_specific_error_then_conversation_can_continue(case_run):
    turn = discuss(case_run, "通过了吗？", lambda _: '{"feedback":"通过了。","evidence_line":22}')
    assert "missing test line" in turn["error"]
    assert replies_left(case_run) == 5

    def respond(messages):
        assert all(turn["error"] not in m["content"] for m in messages)
        return '{"feedback":"当然可以。"}'
    assert discuss(case_run, "可以再问吗？", respond)["excerpt"] == ""

@pytest.mark.parametrize("limit", [3, 5, 8, None])
def test_question_round_options(case_run, limit):
    case_run["round_limit"] = validate_round_limit(limit)
    for _ in range(limit or 30):
        discuss(case_run, "Why?", lambda _: '{"feedback":"Here is a clue."}')
    assert replies_left(case_run) == (0 if limit else None)


@pytest.mark.parametrize("value", [0, -1, True, "5", 2.5])
def test_invalid_round_limits(value):
    with pytest.raises(ValueError):
        validate_round_limit(value)


def test_standard_answer_after_last_question_is_separate_and_cached(case_run):
    case_run.update(report={"status": "passed"}, round_limit=1)
    discuss(case_run, "How many?", lambda _: '{"feedback":"3"}')
    calls = case_run["model_calls"]
    def respond(messages):
        assert "technical instructor" in messages[0]["content"]
        data = json.loads(messages[1]["content"])
        assert data["evidence"]["run_checks"]["output"] == "3 passed in 0.03s"
        return json.dumps(dict(conclusion="The tests passed.", analysis="Three counts agreed.",
                               recommended_action="Keep the function.", verification="Try another mixed list."))
    with pytest.raises(ValueError, match="incomplete"):
        explain_case(case_run, lambda _: '{}')
    answer = explain_case(case_run, respond)
    assert explain_case(case_run, lambda _: pytest.fail("Duplicate call")) == answer
    assert case_run["model_calls"] == calls + 2 and replies_left(case_run) == 0
