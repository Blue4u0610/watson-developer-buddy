# Watson · Local investigation

In PyCharm, select this project's `.venv/bin/python` as the interpreter. Run
`investigate.py` and choose a classroom case when prompted. In the PyCharm
terminal, starting in this folder:

    .venv/bin/python investigate.py calculator --question "Help Holmes investigate division."

For a fresh installation, run `python3 -m venv .venv` and
`.venv/bin/python -m pip install -r requirements.txt`.
Set OPENAI_API_KEY and OPENAI_MODEL in the local .env file. Use a model available
to your account that supports Chat Completions and JSON output. For DeepSeek,
use --provider deepseek and set DEEPSEEK_API_KEY and DEEPSEEK_MODEL.
Keep credentials in the local environment.

The console prints each model-selected action and tool evidence. The complete
record, including the original observations, goes in evidence/live/. A service
failure or exhausted budget produces an incomplete result. CLI exit codes are
0 for a completed investigation, 1 for an incomplete investigation and 2 for
invalid configuration or input.

Offline controller checks: `.venv/bin/python -m pytest -q checks`.
The checks use scripted model decisions and run the real classroom tools.
The original classroom tests are in tests/; intentional failures belong to the
investigation. The initial tool-only observations are in evidence/classroom-baseline.json.

## Discuss a deduction

Run `investigate.py` with no arguments for the interactive console. Choose the
case, provider and model. After the first clue, type `discuss` to send a short
deduction, `reveal` to generate the standard answer or `done` to exit.
The model receives the active case's tool observations and previous discussion.
The default is five question rounds. Use `--rounds 3`, another positive integer, or `--rounds unlimited`. The live standard answer is generated once per case and saved separately from chat.

    .venv/bin/python investigate.py calculator --deduction "All divisions fail."
    .venv/bin/python investigate.py task_counter --provider deepseek --model deepseek-flash
    .venv/bin/python investigate.py calculator --replay

Replay reads the latest complete investigation for the selected case. The
optional deduction and feedback are saved locally with that investigation.

## Local investigation desk

Start the Streamlit interface from this folder:

    .venv/bin/python -m streamlit run app.py --server.address 127.0.0.1 --server.port 8502

Click Watson or his speech bubble, pick an illustrated case card, edit the question or model
and select **Run my buddy**. The conversation opens with your request. Watson’s status updates as evidence arrives, and the first finding appears in the same conversation.
Choose 5 question rounds (default), 3, Custom or Unlimited. Each successful follow-up uses one round. The opening investigation has its own budget of five model calls and four tool executions. **Explain this case** uses one separate model request and remains available after the last round. Opening a generated answer again uses the stored result. Private notes never spend a round. The complete conversation remains on screen; each follow-up includes the case evidence and the latest 24 answered questions.
Type a deduction and press Enter to send or Shift+Enter for a new line. Expand the
investigation trail or explanation to review the evidence. Open `/?replay=calculator`
for a read-only example. Use **Saved runs** to open a historical case, or
**Reset** to return to the entrance. New browser investigations stay in the
visitor's session. The evidence/live directory supplies previously saved CLI runs.
The component in desk/ uses local assets, including the bundled OFL-licensed
Instrument Serif font. API credentials are read by the Python server only.
