bx upload: local files into a page

  bx upload 'input[type=file]' ./a.mp4 ./b.mp4   hidden inputs match too
  bx upload "Select files" ./photo.png           a button: bx clicks it and
                                                 answers the file chooser

The target is the input (selector, name, id, test id or label) or the button
that opens the chooser. When nothing matches and the page has exactly one file
input, bx uses it and says so. Files for one `multiple` input go in one call.
Size doesn't matter. Windows and WSL paths both work.

The answer lists what the input received. That is all it proves. Wait for
the app's own sign that the upload finished: --until "<text>".

  - A missing file exits 1 (file_not_found) before the page is touched.
  - If the button opens a menu or a dialog, bx click it first, then upload to
    'input[type=file]'.
  - bx agent can't upload.
  - With --chrome it needs the extension's "Allow access to file URLs" switch.
    If that is off the command exits 3 and says so. Only the user can turn it
    on. After that they lend the window again.
