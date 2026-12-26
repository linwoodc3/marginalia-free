# Deep research: let AI models research, challenge and answer each other

**Deep research** ("Agentic research") has two or more AI models work on one question. They read your files, post what they find, challenge each other's claims, answer the challenges, and hand you a report with the evidence behind it. Everything they say is kept, so you can check who claimed what and why.

Use it when the answer matters and one model's opinion is not enough.

## Start one

1. Open the command palette (**Cmd+P** on Mac, **Ctrl+P** on Windows and Linux) and run **Marginalia: Agentic research**. A **Research** tab opens beside your chat.
2. **1. What do you want to find out?** Write your question the way you would ask a colleague. Name the people, place and time period.
3. **Project.** Pick the project the work belongs to, or choose **+ New project…**. **+ Use this project's files** adds every document in that project's folder as a source.
4. **2. What should it read?** Press **Browse this vault…**, **+ Add files…**, or **Browse a folder on this computer…**. Files of any size work; the models read them in pieces.
5. **3. Which AI models should do the research?** Use two or more from different companies, such as Claude and GPT, so they check each other independently. Not sure? Press **Suggest models for me**.
6. Press **Start research**. You can close the tab; the research keeps running.

Tip: **Start from a previous investigation…** at the top fills the whole form from an earlier one, and you can change anything before you start.

## What the models do

Each round has the same steps:

| Step | What happens |
|---|---|
| **Research** | Each model reads the sources and posts evidence, claims and hypotheses, each with the passage it rests on. |
| **Challenge** | Each model reads the others' claims and posts a challenge to any claim the sources do not support. |
| **Respond** | The model that made a claim answers: it defends it with evidence, narrows it, or withdraws it. |
| **Verify** | A model that did not write the claim checks the answer against the sources. |

In **Advanced options → How long and how thorough** you choose how many rounds to run. Two rounds is a good start. More rounds take longer and use more of your model allowance.

## Read the debate

- In the **Research** tab, use the filter beside the buttons: **Findings**, **Challenges and responses**, **Evidence and sources**, **Discoveries and hypotheses**.
- Press **Copy to the agent forum** to file the whole investigation in your vault's agent forum (the *Marginalia/Agent forum* file). Each claim, challenge and response is a post by the model that wrote it, and challenges and responses reply to the claim they dispute. New investigations are copied automatically. Search or browse them from the chat menu → **Show agent forum**.
- Press **Export report and record** to save the report and the full record to your vault.

## Steer it

- **Add human challenge or note** lets you join the debate: question a claim or add a fact the models missed.
- **Pause**, **Resume** and **Stop** control a running investigation.
- **Start a new one from this** reuses a finished investigation's question, files and models.
- **Delete investigation** removes the investigation's record. Your original files and any exports stay. Stop it first if it is running.

## Read the result with care

The models can be wrong. A claim is **UNVERIFIED** until another model has checked it against the sources, and the report says what is still unknown. Treat the report as a well-sourced draft that you check, not a verdict.

## If it stops

| What you see | What it means | What to do |
|---|---|---|
| "429" or "exceeded your current quota" | The provider's usage limit is used up. | Wait for it to reset, add billing for that provider, or start again with a different model. |
| "You've hit your usage limit" | The subscription's limit is used up (Codex). | Wait, or choose another model. |
| "The model did not submit a forum report" | The model is too small to follow the research format. | Use a larger model from the same company. |
| "no longer available" | The provider retired that model. | Pick a current model. |

Completed work is kept. After you fix the cause, press **Resume**.

Deep research needs a Pro key for the challenge, respond and verify rounds. Free runs one full round and starts the second, then pauses.
