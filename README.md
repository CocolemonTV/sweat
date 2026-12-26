# Sweat

[![Sweat](og.png)](https://cocolemon.tv/sweat/)

How hard your programs work. It builds them, starts them, checks their pulse, tests them, picks them back up, and puts them away.

```text
lift shop "./out/shop" {
    build "blood build --dev -o out/shop"
    watch ".blood"
    pulse "http://localhost:3210/"
}

form "the menu" "http://localhost:3210/" { says "lemonade" }

reps 500 "http://localhost:3210/" { together 20 under 200ms }
```

It started as a joke next to [Blood](https://github.com/anomalyco/blood) and [Tears](https://github.com/CocolemonTV/tears). Then it turned out Blood needed it. You can [try it in your browser](https://cocolemon.tv/sweat/).

## Why Blood needs it

- There is no watch mode. `blood run --watch` is [an open request](https://github.com/anomalyco/blood/issues/2531), and until then "each project needs its own script".
- One bug in one request stops the whole web server. [Blood's docs](https://github.com/anomalyco/blood/blob/dev/pkg/http/README.md) say "a process supervisor can restart the server". This is one.
- `blood test` tests your code. Nothing tests the running program from the outside.

None of that is only about Blood, so Sweat runs any command you can type.

## Get started

You need Node 20 or newer.

```sh
git clone https://github.com/CocolemonTV/sweat
npm install -g ./sweat
sweat test sweat/examples/shop.sweat   # try it on a pretend lemonade shop
```

Then in your own project:

```sh
sweat new    # looks at your folder and writes a first file
sweat run    # builds it, starts it, and does it again on every save
```

It knows Blood and Node projects, and writes a blank one for the rest. It works for command line tools too: they run, finish, and run again when you save.

| | |
|---|---|
| `sweat new` | writes a first file for whatever is in this folder |
| `sweat run` | starts everything and keeps it going. Ctrl+C puts it all away |
| `sweat test` | starts everything, checks its form, does the reps, puts it all away |
| `sweat check` | reads the file and starts nothing |

They use the `.sweat` file in the folder you're in. If there are two, say which one.

`run` and `test` exit 1 if something went wrong, so they work in CI.

## What it does

**Save a file, get a new app.** With `build` and `watch`, every save builds and restarts. The old one keeps running while the new one builds, and a bad build never knocks over a good one.

**Picks it up when it drops.** You get 3 `sets`, with a `rest` between them. Stay up for a minute and you earn them back.

**Notices when it freezes.** A program can hang without crashing. Sweat checks the `pulse` every 5 seconds, and three missed beats is a flatline.

**Leaves nothing on the floor.** Whatever it started gets racked, including anything *that* started. No more "port 3000 is already in use".

**Tests from the outside.** `form` visits an address or runs a command, and checks the answer.

**Load tests.** `reps` sends a crowd. It only goes to localhost, because flooding somebody else's site is an attack.

**Tells somebody.** When it's out of sets, `cry` runs a command and hands it the last 40 lines. `tears read shop.tears` is a good one.

## The whole language

```text
warmup "npm install" spotter 2m      // runs first. spotter is a time limit

lift api "node api.js" {             // a program to keep running
    pulse 3000 every 5s              // a port, "http://an/address", or none. required
    build "make"                     // runs before every start
    watch ".js .json"                // file endings
    sets 3
    rest 1s
    after db                         // waits until db has a pulse
    cry "tears read api.tears"
}

form "makes an order" "POST http://localhost:3000/orders" {
    send "{\"cups\": 2}"
    status 201
    says "thank you"
    under 1s
}
form "prints help" "./out/shop --help" { says "usage" }

reps 500 "http://localhost:3000/" {
    together 20                      // at the same time
    under 200ms                      // for 95% of them
}

cooldown "docker compose down"       // runs last, whatever happened
```

Leave out the `pulse` and it won't start: "`api` has no pulse. how would you know it's still alive?"

## All three together

[`examples/blood`](examples/blood) is a lemonade shop.

| File | Says |
|---|---|
| `main.blood` | what the shop does |
| `shop.sweat` | how it's built, started, tested and picked back up |
| `shop.tears` | what people read when it breaks |

```sh
cd sweat/examples/blood
sweat run shop.sweat    # build it, open it, rebuild on every save
sweat test shop.sweat   # visit it, then send 500 people
tears test shop.tears   # check the letters
tears docs shop.tears   # write docs.html
```

You need [Blood](https://blood-lang.org/) (tested with 0.0.24) and [Tears](https://github.com/CocolemonTV/tears) for this one. `blood test` still tests the code inside.

[Tested on every change](https://github.com/CocolemonTV/sweat/actions) on macOS, Linux and Windows, with a brand-new Blood project on each. On Windows your commands run in `cmd`, so write them the way `cmd` likes them. The Blood shop in `examples` uses `mkdir -p`, so that one is for macOS and Linux.

Not affiliated with Blood. [MIT licensed](LICENSE).
