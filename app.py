"""Streamlit entry point for Watson's investigation desk."""
import json
import os

import streamlit as st
from dotenv import load_dotenv
from openai import OpenAI
from streamlit.components.v1 import declare_component

from investigate import MODELS, provider_decision
from tools import CASES, ROOT
from watson.discussion import DEFAULT_ROUNDS, discuss, explain_case, replies_left, save_notebook_turn, validate_round_limit
from watson.investigation import Investigation, ServiceUnavailable

st.set_page_config(page_title="Watson · The Investigation Desk", page_icon="♦", layout="wide")
load_dotenv(ROOT / ".env")
case_desk = declare_component("watson_desk", path=str(ROOT / "desk"))
st.html("""
<style>
header[data-testid="stHeader"]{display:none}
.stMainBlockContainer{padding:0;max-width:none}
[data-testid="stMainBlockContainer"]>div>div{gap:0}

</style>
""")
state = st.session_state
ENDPOINT = {"openai": "https://api.openai.com/v1", "deepseek": "https://api.deepseek.com"}


def client_for(provider):
    name = provider.upper() + "_API_KEY"
    key = os.getenv(name)
    if not key:
        try:
            key = st.secrets.get(name)
        except FileNotFoundError:
            pass
    if not key:
        raise ValueError("Live service is not configured. Choose another provider or open Saved runs.")
    return OpenAI(api_key=key, base_url=ENDPOINT[provider], timeout=30, max_retries=0)


def replay(case):
    for path in sorted((ROOT / "evidence/live").glob(f"{case}-*.json"), reverse=True,
                       key=lambda p: p.stat().st_mtime):
        saved = json.loads(path.read_text())
        if saved.get("status") == "complete" and saved.get("case_id") == case:
            return saved
    raise ValueError("There is no saved investigation for this case yet. Choose another file or run it live.")


def clear_case():
    for name in ("record", "mode", "notice", "investigation", "current_case"):
        state.pop(name, None)


# A review link opens a labeled local replay without spending a model call.
if "initial_route" not in state:
    state.initial_route = True
    requested = st.query_params.get("replay")
    if requested in CASES:
        try:
            state.record = replay(requested)
            state.current_case, state.mode = requested, "replay"
        except ValueError as exc:
            state.notice = str(exc)
            state.current_case = requested

active = state.get("investigation")
event = case_desk(progress=active.run if active else None, models=MODELS, current_case=state.get("current_case"),
                  record=state.get("record"), mode=state.get("mode"), notice=state.get("notice"),
                  replies_left=replies_left(state.record) if state.get("record") else None,
                  acknowledged=state.get("last_event"), key="desk")
if isinstance(event, dict) and event.get("seq") != state.get("last_event"):
    state.last_event = event.get("seq")
    action = event.get("action")
    if action in ("discuss", "explain"):
        run = state.get("record")
        if run and run.get("id") == event.get("run_id") and state.get("mode") == "live":
            try:
                note = event.get("note")
                if action == "explain":
                    if not run.get("standard_answer"):
                        with client_for(run["provider"]) as client:
                            explain_case(run, provider_decision(client, run["model"]))
                elif not isinstance(note, str):
                    raise ValueError("Enter your deduction first.")
                elif event.get("notebook") is True:
                    save_notebook_turn(run, note)
                elif replies_left(run) == 0:
                    raise ValueError("Live replies have ended. Open the explanation or choose to write a personal note.")
                else:
                    with client_for(run["provider"]) as client:
                        discuss(run, note, provider_decision(client, run["model"]))
                state.pop("notice", None)
            except (ValueError, ServiceUnavailable) as exc:
                state.notice = str(exc)
        st.rerun()
    clear_case()
    if action == "clear":
        st.query_params.pop("replay", None)
    if action in ("run", "replay"):
        case = event.get("case")
        try:
            if not isinstance(case, str) or case not in CASES:
                raise ValueError("Choose one of the three case files.")
            state.current_case = case
            if action == "replay":
                state.record = replay(case)
                state.mode = "replay"
            else:
                provider, model = event.get("provider"), event.get("model")
                if not isinstance(provider, str) or model not in MODELS.get(provider, ()):
                    raise ValueError("Choose a supported provider and model.")
                limit = validate_round_limit(event.get("round_limit", DEFAULT_ROUNDS))
                state.investigation = Investigation(case, event.get("question"), provider, model)
                state.investigation.run["round_limit"] = limit
                state.mode = "live"
        except ValueError as exc:
            state.notice = str(exc)
    st.rerun()

if active:
    run = active.run
    try:
        with client_for(run["provider"]) as client:
            finished = active.advance(provider_decision(client, run["model"]))
    except ValueError as exc:
        run["error"] = str(exc)
        finished = True
    if finished:
        state.record = run
        state.pop("investigation", None)
    st.rerun()
