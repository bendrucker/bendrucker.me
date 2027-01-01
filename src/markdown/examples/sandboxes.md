Each of these runs a command that can write only to the current directory:

```sh tab="Bubblewrap" short="bwrap"
#!/bin/sh
exec bwrap --ro-bind / / --dev /dev --proc /proc \
  --bind "$PWD" "$PWD" \
  --unshare-pid --die-with-parent \
  "$@"
```

```sh tab="Seatbelt" short="sbt"
#!/bin/sh
exec sandbox-exec -D DIR="$PWD" -p '
  (version 1) (allow default)
  (deny file-write*)
  (allow file-write* (subpath (param "DIR")) (subpath "/dev"))' \
  "$@"
```

```sh tab="Sandbox Runtime" short="srt"
#!/bin/sh
exec srt --settings sandbox.json "$@"
```

```sh tab="Docker Sandboxes" short="sbx"
#!/bin/sh
name="sandbox-$(basename "$PWD")"
sbx create --name "$name" shell "$PWD" >&2
exec sbx exec -i "$name" "$@"
```

The post carries on here, and this line holds still as the tabs switch.
