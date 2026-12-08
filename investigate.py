"""Run Watson in a PyCharm terminal, or directly with the PyCharm Run button."""
import argparse
import json
import os
import sys

from dotenv import load_dotenv
from openai import APIError, APIStatusError, OpenAI

from tools import CASES, ROOT
from watson.investigation import ServiceUnavailable, investigate
from watson.discussion import DEFAULT_ROUNDS, discuss, explain_case, replies_left, validate_round_limit


def provider_decision(client, model):
    def decide(messages):
        try:
            reply = client.chat.completions.create(model=model, messages=messages,
                                                   response_format={"type": "json_object"})
        except APIStatusError as exc:
            raise ServiceUnavailable(f"Provider returned HTTP {exc.status_code}. Check model access, key or quota.") from None
        except APIError:
            raise ServiceUnavailable("The provider did not respond successfully. Check the connection and try again.") from None
        if not reply.choices or not reply.choices[0].message.content:
            raise ServiceUnavailable("The provider returned no action.") 
        return reply.choices[0].message.content
    return decide


def print_event(event):
    if event["action"] == "final":
        print("\n[final] Report ready. Read the clue or reveal the explanation.", flush=True)
        return
    print(f"\n[{event['action']}] {event['reason']}", flush=True)
    observation = event.get("observation", {})
    if "source_code" in observation:
        print(observation["source_code"].rstrip())
    for rule in observation.get("requirements", []):
        print(" •", rule)
    if "output" in observation:
        print(observation.get("command", "pytest"), "| exit", observation.get("exit_code"))
        print(observation["output"].rstrip())


MODELS = {"openai": ("gpt-5.5", "gpt-5.4", "gpt-5.4-mini", "gpt-4.1", "gpt-4.1-mini", "gpt-4o-mini"),
          "deepseek": ("deepseek-v4-pro", "deepseek-flash")}


def reveal(run):
    if run.get("standard_answer"):
        for field, text in run["standard_answer"].items():
            print(f"\n{field.replace('_', ' ').title()}\n{text}")
        return
    for field in ("explanation", "next_step", "limitation"):
        print(f"\n{field.replace('_', ' ').title()}\n{run['report'][field]}")


def generate_answer(run, decide):
    try:
        explain_case(run, decide)
        reveal(run)
    except (ValueError, ServiceUnavailable) as exc:
        print(exc)
    save(run)


def show_finding(run):
    report = run["report"]
    if report.get("overview"):
        print("\n" + report["overview"])
    for field in ("status", "requirement", "excerpt", "hint"):
        print(f"\n{field.title()}\n{report[field]}")


def saved_replay(case):
    folder = ROOT / "evidence" / "live"
    for path in sorted(folder.glob(f"{case}-*.json"), key=lambda p: p.stat().st_mtime, reverse=True):
        run = json.loads(path.read_text())
        if run["status"] == "complete" and run["case_id"] == case:
            print(f"SAVED REPLAY · {run['created_at']} · {run['provider']} / {run['model']}")
            print(run["question"])
            for event in run["trace"]:
                print_event(event)
            show_finding(run)
            reveal(run)
            return 0
    print("No completed investigation has been saved for this case.")
    return 1


def save(run):
    folder = ROOT / "evidence" / "live"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{run['case_id']}-{run['id']}.json"
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(run, indent=2, ensure_ascii=False) + "\n")
    temp.replace(path)
    return path


def reply_to_note(run, note, decide):
    try:
        turn = discuss(run, note, decide)
    except ValueError as exc:
        print(exc)
        return
    if "error" in turn:
        print(turn["error"])
    else:
        print(f"\nWatson: {turn['feedback']}")
        if turn["excerpt"]:
            print(f"Evidence: {turn['excerpt']}")
    save(run)


def main():
    load_dotenv(ROOT / ".env")
    parser = argparse.ArgumentParser(description="Watson — investigate a classroom case")
    parser.add_argument("case", nargs="?", choices=sorted(CASES))
    parser.add_argument("--provider", choices=tuple(MODELS))
    parser.add_argument("--model")
    parser.add_argument("--question", default="Watson, show me the complete source code for this program, then explain in detail what it does and how it works.")
    parser.add_argument("--deduction", help="Discuss this note after the investigation.")
    parser.add_argument("--rounds", default=str(DEFAULT_ROUNDS), help="Number of user questions, or unlimited")
    parser.add_argument("--reveal", action="store_true", help="Generate the standard case answer.")
    parser.add_argument("--replay", action="store_true", help="Read the latest completed local run without model calls.")
    args = parser.parse_args()
    try:
        limit = validate_round_limit(None if args.rounds.lower() == "unlimited" else int(args.rounds))
    except ValueError:
        parser.error("Use a positive whole number or unlimited for --rounds.")
    interactive = args.case is None
    case = args.case or input("Choose a case (calculator / task_counter / average): ").strip()
    if case not in CASES or not 0 < len(args.question.strip()) <= 2000:
        parser.error("Choose a valid case and a question of 1–2000 characters.")
    if args.replay:
        return saved_replay(case)
    provider = args.provider
    if interactive and not provider:
        provider = input("Provider: openai / deepseek [openai]: ").strip()
    provider = provider or "openai"
    if provider not in MODELS:
        parser.error("Choose openai or deepseek.")
    prefix = provider.upper()
    key = os.getenv(prefix + "_API_KEY")
    default = os.getenv(prefix + "_MODEL") or MODELS[provider][0]
    model = args.model
    if interactive and not model:
        choices = dict.fromkeys((default, *MODELS[provider]))
        model = input(f"Models: {', '.join(choices)} [{default}]: ").strip()
    model = model or default
    recovery = f"Retry this case, change --provider or --model, or use: investigate.py {case} --replay"
    if not key:
        print(f"Set {prefix}_API_KEY in the local .env. {recovery}", file=sys.stderr)
        return 2
    endpoint = "https://api.openai.com/v1" if provider == "openai" else "https://api.deepseek.com"
    with OpenAI(api_key=key, base_url=endpoint, timeout=30, max_retries=0) as client:
        decide = provider_decision(client, model)
        run = investigate(case, args.question, decide, provider=provider, model=model, on_event=print_event)
        run["round_limit"] = limit
        path = save(run)
        print(f"\nRecord: {path.relative_to(ROOT)}")
        if not run["report"]:
            print(run["error"], recovery, sep="\n")
            return 1
        show_finding(run)
        if args.deduction:
            reply_to_note(run, args.deduction, decide)
        if args.reveal:
            generate_answer(run, decide)
        while interactive:
            try:
                left = replies_left(run)
                allowance = "Unlimited questions" if left is None else f"{left} questions left"
                pick = input(f"\n{allowance} · discuss / reveal / done [done]: ").strip().lower()
                if pick in ("", "done"):
                    break
                if pick == "reveal":
                    generate_answer(run, decide)
                elif pick == "discuss" and replies_left(run) != 0:
                    reply_to_note(run, input("My deduction: "), decide)
                else:
                    print("Choose an available action. Revealing the explanation is always available.")
            except (EOFError, KeyboardInterrupt):
                break
    print(f"COMPLETE · {run['model_calls']} model calls in total · {run['tool_calls']}/4 tools")
    return 0


if __name__ == "__main__":
    sys.exit(main())
