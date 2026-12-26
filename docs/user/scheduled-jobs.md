# Run a scheduled job

**In short:** Test the request in a normal chat first, then save it under **…** below the message box → **Scheduled jobs**, and use **Run now** to check it.

Every plan can keep up to **three** scheduled jobs running. **Pro** removes the limit. If you have more than three turned on without Pro, the first three keep running and the rest wait; nothing is deleted. Each job saves a request and opens a new chat at a daily, weekday, or weekly time. You can use Marginalia while it is open, or ask this computer's own scheduler to open Obsidian when the time arrives.

## Create and test a job

1. First run the request in an ordinary chat. If it uses email, news, or another account, [connect and check that source](connections.md) first.
2. In chat, click **…** at the far right of the strip **under** the message box, then **Scheduled jobs → New scheduled job**.
3. Give it a name, write **What should Marginalia do?**, choose **How often** and **Time**, and optionally select a project. The request becomes the first message in a new chat.
4. Leave **Use this computer’s schedule** on if you want the operating system to open Obsidian at the appointed time. Turn it off if the job should run only when Marginalia is open. Click **Save**.
5. In the job list, choose **Run now** to test the request, AI model, and connections. If the job says **On this computer**, choose **Test computer schedule** to test the computer-to-Obsidian handoff. These are two different checks.

![A filled scheduled-job form before saving](images/scheduled-job-form.png)

![Where to open Scheduled jobs](images/chat-options.png)

Try a narrow first request: `Every weekday at 08:00, review my calendar for today and list meetings that need preparation. Cite the event titles.` For an email briefing, specify which account and time window to read.

## What happens when Marginalia is closed

With **Use this computer’s schedule** on, Marginalia registers a user-level task in Windows Task Scheduler, a macOS LaunchAgent, or a Linux user systemd timer. At the set time it opens an `obsidian://` link for the vault. You must be signed in to a desktop session, and the computer must be on and available. The job does not wake a sleeping or powered-off computer. A missed run is handled once when Marginalia next opens, rather than replaying every missed occurrence.

The list says **On this computer** when the native task is installed. On another computer with the synced vault, choose **Set up on this computer**. Use **Pause**, **Resume**, the pencil, or the trash icon to manage a job. The saved request follows Marginalia's normal access approvals; a computer task does not itself send or publish anything.

For operating-system checks and the exact task names, see [Computer scheduled jobs](../features/system-scheduled-jobs.md).
