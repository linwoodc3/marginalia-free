# Computer scheduled jobs

Marginalia Pro can save a daily, weekday, or weekly request and register it with this computer's scheduler. The agent's `schedule_draft` tool makes a review link; saving the filled-in form creates the computer task. The request stays in Marginalia's settings. The computer task contains only a vault name, job ID, and random trigger key.

At the scheduled time, the computer opens an `obsidian://` link. Obsidian opens the vault, and Marginalia starts the saved request in a new chat when the pane is idle. The person must be signed into a graphical desktop session. A sleeping or powered-off computer does not run the request at that instant; Marginalia collapses missed runs into one when the chat next opens. The computer task does not send email or publish anything by itself; the saved request and the agent's ordinary permissions still govern what it can do.

## Test on each operating system

1. In Marginalia's chat menu, open **Scheduled jobs**. Create a short request five minutes from now and leave **Use this computer's schedule** on. Save it. The list should say **On this computer**.
2. Click **Test computer schedule**. Obsidian should open or focus and Marginalia should confirm that the computer task reached it. This checks the OS task and URL handoff.
3. Click **Run now** to test the request and its model or connections. A new chat should contain the result.
4. Create a second job five minutes ahead, close Obsidian but stay signed in, and wait. The OS should open Obsidian and Marginalia should start the job. Then pause or delete it and confirm the OS entry is removed.

The native entries are named `Marginalia-<id>` in Windows Task Scheduler, `com.marginalia.<id>` in macOS LaunchAgents, and `marginalia-<id>.timer` in Linux user systemd. Linux also needs a registered `obsidian://` URL handler (`xdg-mime query default x-scheme-handler/obsidian`); Marginalia checks this when installing a job. If a vault syncs to another computer, its request appears there with **Set up on this computer** until that computer has its own native task.

Windows tasks run with the signed-in user's limited rights and are set to start on battery or after a missed time. macOS uses the user's LaunchAgent. Linux uses a persistent user timer and `xdg-open`. These tasks do not request administrator rights or wake a computer from sleep.
