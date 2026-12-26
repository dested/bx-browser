bx record: a video of one tab, with a transcript

  bx record start checkout-bug --follow    the browser isn't restarted
  ...drive, or: bx run flows/checkout.flow.ts --record
  bx record mark "total jumps here"        a chapter in the transcript and report
  bx record stop                           the report builds in the background
  bx record status                         what is recording or still building

It films the active tab. --tab <id> picks another (the id from bx --json tabs),
--follow moves with whichever tab becomes active.

recordings/<slug>/ gets video.webm, transcript.txt (every action and mark with
its time, passwords left out), recording.json and, a second or two later,
report.md with key frames. Point the user at report.md. `stop --distill` waits
for it; `stop --mp4` adds an mp4 (needs ffmpeg with libx264). Add recordings/ to
the project's .gitignore.

Something went wrong and nobody was filming? Keep a rolling buffer:

  bx record start --ring 60        the newest 60 s, in memory only
  bx record save --last 30         package the last 30 s and carry on
