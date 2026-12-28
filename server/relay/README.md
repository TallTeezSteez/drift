# Drift server (workspaces and live sharing)

The small program on the home server (Unraid) that keeps shared workspaces in step, even when the other computers are off.
It keeps its own copy in the folder you give it; every person's Drift also has the pages on its own computer.

## Unraid (Docker), one time

1. Copy this `server/relay` folder to the server, for example `/mnt/user/appdata/drift-relay`.
2. In the Unraid terminal (the first line goes to that folder, the second makes the storage folder, the third builds the program, the last starts it):
   ```
   cd /mnt/user/appdata/drift-relay
   mkdir -p data && chown 99:100 data
   docker build -t drift-relay .
   docker run -d --name drift-relay --restart unless-stopped --user 99:100 -p 1234:1234 -v /mnt/user/appdata/drift-relay/data:/data -e DRIFT_RELAY_KEY=PUT-A-LONG-RANDOM-KEY-HERE drift-relay
   ```
3. Check it: open `http://SERVER-IP:1234` in a browser. It says "Drift relay is running" and "Workspaces: ready".
4. In Drift: click the workspace's name (top left) > Add server. Address `ws://SERVER-IP:1234`, and the same key.

## Already have the old one (live sharing only)?

Copy the new files over the old ones, then (stop it, take the old one away, build the new one):
```
docker stop drift-relay && docker rm drift-relay
```
and do step 2 again with the same key. Nothing is lost: the old one kept nothing.

## Online, with nothing to install on the computers (Tailscale Funnel)

Funnel gives the server a secure web address (`wss://…`) that works from anywhere. Tailscale runs only on the Unraid server;
the computers using Drift need nothing extra. The router stays closed.

1. Use a long key: at least 32 random characters (1Password's password maker, letters and numbers). Anyone with the key and
   the address can open your shared workspaces, so the key only goes out inside a Drift invite.
2. Start the relay with `-e TRUST_PROXY=1` added to the `docker run` line above (stop and remove the old one first, same key or a new
   long one). Then a stranger guessing keys gets turned away for 15 minutes after 10 wrong tries, without locking out everyone else.
3. In the Unraid terminal (turns on Funnel on port 8443 and sends it to the relay; `--bg` keeps it on after you close the terminal):
   ```
   tailscale funnel --bg --https=8443 1234
   ```
   The first time it prints a link to allow Funnel for your Tailscale account: open it and click Allow, then run the line again.
   It prints the address, like `https://server.your-tailnet.ts.net:8443`.
4. Check it: open that address in a browser on your phone with Wi-Fi off. It says "Drift relay is running".
5. In Drift: workspace name > the server > Address `wss://server.your-tailnet.ts.net:8443` (the same address, `wss://` in front, no
   `https://`). Copy a fresh invite for anyone you share with; old invites still point at the home address.

To take it offline again: `tailscale funnel --https=8443 off`.

## Good to know

- Without Funnel, away from home works only through Tailscale on each computer (`ws://100.x.y.z:1234`). Never open the port on the router.
- Keep the key in 1Password.
- Back up the `data` folder. It also keeps a copy of each workspace for the last 7 days by itself.
