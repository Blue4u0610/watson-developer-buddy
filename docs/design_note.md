# Watson — A Python investigation partner

**Design note · 8 December 2026 · Target for implementation**

**Who and why.** A beginner plays Sherlock Holmes and investigates a small Python program. Watson, a patient Bug Detective, helps Holmes distinguish what the program should do from what a test actually observed. Watson points out the detail he would underline in his case notes, then leaves Holmes to draw the inference. Later clues build on the opening observation and Holmes’s own words. Every technical claim still needs evidence.

**Tools.** `inspect_case(case_id)` reads the selected program, its written requirements and its supplied tests. `run_checks(case_id)` executes those tests with pytest and returns the command, exit status and output. Only the bundled classroom cases can run.

**Investigation workflow**

1. Holmes chooses a case card: Calculator, Task Counter or Average. Initially none is selected. The English interface provides an editable default question. OpenAI is the default provider; visitors can choose DeepSeek and select a supported model. The default model is `gpt-5.5`. The model list begins with the flagship for each provider.
2. On **Run my buddy**, the model chooses an action. The app validates the tool and case, executes the tool and returns the observation to the model. Holmes enters the conversation immediately. Watson stays beside the table while a short message updates as tool observations arrive. The completed investigation trail contains each action, reason and recorded result.
3. Once inspection and test evidence are available, Watson leads with the outcome, relevant requirement and a short excerpt of actual output. Watson answers in the request’s language and preserves quoted evidence. Holmes can discuss the hint or select **Explain this case** for an independent technical answer.
4. In the conversation, Holmes can type a deduction and press Enter or select **Send**. Watson stays on the left, with left-pointing replies and right-pointing messages from Holmes. Watson answers the latest message in the context of the exchange. He can explain a term, address a correction or weigh a deduction. When he cites a test result, the attached excerpt is checked against the captured output. The interface stays in English throughout the exchange.

**Limits and recovery.** The automatic investigation allows five model calls and four tool executions. Users choose five question rounds (default), three, a positive custom count, or unlimited rounds. Each successful follow-up costs one round. **Explain this case** makes a separate request to the selected model using the original case evidence. A successful answer is retained for the session. Reset or a case change clears the active investigation. If a model is unavailable, Holmes chooses whether to retry, switch models or replay a clearly labeled saved run.

**Human judgment.** The developer decides what the requirements mean, whether evidence supports a finding and which changes are acceptable. For example, Task Counter requires a boolean `done` field. Testing a missing field would explore a new requirement. Watson can suggest that extension; the developer decides whether to adopt it.

**Visual direction.** A half-length, halftone Watson greets Holmes on the right. Holmes clicks Watson or his speech bubble to enter. The cover fills the viewport. Watson moves from the green cover to the left of the illustrated card table and draws three files from his jacket. Each leaves his hand in turn, flips face up and settles on the green playing field. After the last file lands, he lowers his arm and faces Holmes in a listening pose. While considering a deduction he rests a hand against his chin and looks to one side. When a live reply arrives he faces Holmes and briefly moves his jaw. Hover lifts a card; selecting it fans the others behind it. Only “Run my buddy” starts the investigation. Keyboard controls and reduced-motion settings support the same sequence.
