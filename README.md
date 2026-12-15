# Afterlabor

![Afterlabor’s world map after about 11 simulated years, showing neo-feudal concentration by region and markers for fictional events.](public/assets/afterlabor-share-v3.jpg)

**An atlas of possible AI futures.**

Afterlabor is a speculative artwork about the social consequences of AI. Pick a scenario, change its assumptions, and watch a world map evolve one simulated day at a time. The simulation starts on the visitor’s local calendar date and runs through July 22, 2122 by default. Change the end date under **Advanced assumptions**. Playback starts at 120 simulated days per second.

[Live simulation](https://www.miltonlaufer.com.ar/afterlabor/) · [Milton Läufer’s website](https://www.miltonlaufer.com.ar/) · [GitHub repository](https://github.com/miltonlaufer/afterlabor)

## Quick start

Use Node.js 22.12 or newer on the 22.x line, or Node.js 24 or newer. Run the following from the repository root.

```sh
npm ci
npm test
npm run build
npm start
```

Open [http://127.0.0.1:8080/](http://127.0.0.1:8080/). The simulation runs locally without an account or API key. An AI provider is optional and supplies only the annual weight reviews.

For frontend development, run `npm run dev` and open the URL Vite prints. This starts the frontend and Web Worker with hot reload. To test the AI review endpoint, use one of the production-build commands below.

## Choose a backend

The build produces one frontend in `dist/`. Both backends serve the same relative `adapt-weights.php` endpoint, so switching servers takes no frontend rebuild or URL change. On Node.js, the endpoint is implemented in JavaScript and keeps the filename for compatibility with the deployed PHP build.

### Node.js

```sh
npm run build
npm start
```

The server uses Node.js built-ins to serve the frontend, hashed assets, and the review API. It defaults to `127.0.0.1:8080`. Set `HOST` and `PORT` to change the bind address or port. Set `AFTERLABOR_BASE_PATH` to serve under a subdirectory.

```sh
PORT=8082 AFTERLABOR_BASE_PATH=/afterlabor npm start
```

That example serves the page at [http://127.0.0.1:8082/afterlabor/](http://127.0.0.1:8082/afterlabor/). For public hosting, put the Node.js process behind an HTTPS reverse proxy.

### PHP

```sh
npm run build
npm run start:php
```

The PHP development server serves the build at [http://127.0.0.1:8080/](http://127.0.0.1:8080/). The PHP cURL extension is required for provider requests, and PDO SQLite is required for preset trends. For deployment, copy the **contents** of `dist/`, including `assets/`, `adapt-weights.php`, `preset-trends.php` and `preset-trends-schema.sql`, into the public app directory on a PHP-capable web server. The published demo uses `/afterlabor/`.

We originally used PHP because **miltonlaufer.com.ar** runs on legacy Apache/PHP infrastructure. PHP lets the site serve the app and its review endpoint within that existing setup. The endpoint remains compatible with the legacy PHP 5.6 development container. Use a currently supported PHP release for new deployments.

### Static hosting

For simulation-only hosting, serve `dist/index.html` and `dist/assets/` using a static server. The WebAssembly worker and all scenario controls still run. Annual weight reviews need one of the backends above.

## Configure annual AI weight reviews

Set provider variables in the backend process environment. The browser never receives an API key.

| Variable | Applies to | Purpose |
| --- | --- | --- |
| `AFTERLABOR_OPENAI_API_KEY` | PHP and Node.js | Enables OpenAI and takes precedence over Ollama. Node.js also accepts `OPENAI_API_KEY`. |
| `AFTERLABOR_OPENAI_MODEL` | PHP and Node.js | OpenAI model ID. Defaults to `gpt-4.1-mini`. |
| `AFTERLABOR_OLLAMA_URL` | PHP and Node.js | Base URL of an Ollama server reachable from the backend. |
| `AFTERLABOR_OLLAMA_MODEL` | PHP and Node.js | Installed Ollama model tag. Defaults to `qwen2.5:0.5b`. |

On PHP hosting that cannot set process environment variables, place the OpenAI key in `.config/afterlabor/openai-api-key` under the document root’s parent directory. For example, with `~/public_html` as the document root, use `~/.config/afterlabor/openai-api-key`. Use permissions `0700` for the Afterlabor configuration directory and `0600` for the key file. The PHP process must be able to read it. An environment variable takes precedence over the file.

For example, with Ollama running locally and the model installed, start the Node.js backend as follows. The same variables work with `npm run start:php`.

```sh
AFTERLABOR_OLLAMA_URL=http://127.0.0.1:11434 \
AFTERLABOR_OLLAMA_MODEL=qwen2.5:0.5b npm start
```

A `GET` to `adapt-weights.php` reports whether a provider is configured. Once the check succeeds, the worker sends a same-origin `POST` with `X-Afterlabor: weights-v1` and JSON on each 365-day anniversary with time remaining in the run. When no provider is available, playback continues without annual requests. The request contains the current and previous **simulated world aggregates**, current weights, the model year, and the equity setting. It contains no country-level rows or user-entered text. If you connect a paid provider to a public demo, enforce access controls or request quotas on the endpoint at the server or proxy.

Each response proposes signed changes of up to 10% of each starting weight. The worker bounds effective sensitivities to 50%–150% of the starting weight, within the engine’s 0%–200% range. A starting weight of zero stays at zero. Playback continues during the request. The worker keeps one review in flight and queues only the most recent checkpoint. A successful adjustment affects future days, and failed requests leave the weights as they were. Restarting restores the configured starting weights.

The **AI weight reviews** panel shows the five most recent reviews below Scenario Dispatches. The full download includes snapshots, model identifiers, proposed changes, and effective dates. A new run draws a random seed unless you enter a Scenario seed under Advanced assumptions. Disable reviews for repeatable comparisons with the same seed and the same sequence of settings. With reviews enabled, both the model’s response and its timing can affect the run.

## Use the map

- **Current** extends assumed current trends, with moderate rollout and domestic regulation and limited international coordination. Observations anchor the regional starting profiles. The preset’s policy and adoption settings are scenario assumptions.
- **Rush** assumes faster rollout, weaker regulation, and more job displacement.
- **Coordinated** strengthens domestic and international regulation, raises education and health investment, and enables sovereign equity.

The base rollout slider sets the underlying speed. The rollout slowdown reduces that same rate, with the highest slowdown cutting the base rate by 95%. Domestic regulation applies separately to each region’s own government. A selected region can override the default. International regulation represents coordination between governments. Most settings apply to future days of the current run. Changing the starting data requires a reset or restart.

The map opens with the world aggregate selected and **Deaths Δ** as the default fill. **Fill** controls the country colors. The global and map readouts highlight neo-feudal concentration. Blue-collar and white-collar job losses are both available in the region readout and as map fills. A fixed color scale helps compare dates. The current-range scale shows differences between regions at one date. Use the scroll wheel or pinch to zoom, drag to move a zoomed map, and use **Clear country** in the map header to return to the world aggregate.

The incident overlay shows the latest fictional incident of each selected category in each region over the previous 180 simulated days. Legend counts cover the full run to date. Dispatches illustrate the continuous risk indices, which drive the other model effects. All presets allow one probabilistic hostile AI event. After year three and above 55% average AI adoption, the daily chance rises with adoption and effective rollout speed. Stronger international regulation reduces it. These probabilities are scenario assumptions. Turn the storyline off under Advanced assumptions. If it triggers, the shock raises cyber, terrorism, and conflict pressure and has secondary effects on biothreats and nuclear escalation.

## Interpret the results

Afterlabor explores the consequences of explicit assumptions. Its coefficients and fictional event frequencies have no empirical calibration, and its outcomes should be read as scenarios.

- **GDP impact** compares the current run with the matched no-additional-AI path on the same simulated day. The model accumulates productivity benefits as AI tools are integrated into workflows and subtracts modeled demand, conflict, and policy costs. It abstracts away ordinary economic growth.
- **Bottom 40% income share** describes how much measured income or consumption goes to the lowest-income two fifths within each region. The world figure averages within-region shares using starting-population weights when World Bank baselines are enabled. The readout shows the starting share and the change in percentage points.
- **Poverty and severe food insecurity** show changes from the starting population shares in percentage points. For these metrics, +2 percentage points means 2 more people affected per 100. **Famine Δ** shows changes in modeled famine-like conditions from day zero. The [2026 Global Report on Food Crises mid-year update](https://ssa.foodsecurityportal.org/_assets/sites/default/files/2026-10/ce1690en.pdf#page=11) supplies IPC/CH Phase 5 Catastrophe figures for the covered regions. These assessments and projections have different reference periods and serve as a household-level proxy. Regions without a figure and runs with observed baselines disabled use an assumed zero. Headcount changes use starting populations. A sustained rise in food insecurity together with disruption can add exposure, and a sustained fall can reduce the starting exposure. The recovery rule uses a five-percentage-point improvement as the scale for full recovery.
- **Deaths Δ** leads the card and subtracts the matched control total from cumulative all-cause deaths since day zero. The supporting lines show each total and the difference as a percentage of the starting population. World death totals cover regions with population data. Both paths use the same starting population and birth schedule. Births and deaths change the living population daily. Life expectancy is a simplified mortality-based proxy, and the model omits age structure and migration.
- **Risk, conflict and well-being** use scenario indices. Event glyphs and dispatches represent fictional incidents. An index value and a cumulative case count measure different quantities.

The **Sovereign equity comparison** adapts [Ashish Subedi’s Sovereign Equity After Capitalism](https://asubedi.com.np/blog/sovereign-equity-after-capitalism/). Turn on Sovereign equity to edit the policy settings. The simulation represents a public fund with reserves, citizen dividends and commons spending. It models eligible estates and mature equity with normalized accounts and a trailing five-year payout. The two policy paths share the seed and other settings. If you switch the policy during a run, the paired path also switches in the opposite direction and both policy histories are preserved.

**Neo-feudal concentration** uses an illustrative 0–100 index. [Yanis Varoufakis’s *Technofeudalism*](https://www.yanisvaroufakis.eu/2023/09/07/technofeudalism-has-just-arrived/) informs the premise that concentrated platform power already exists. The model uses the bottom 40% income share as a proxy to set a starting score between 10 and 30 points. This scale is a modeling assumption. In the readouts, a drop from the starting score is green, no change is neutral, and an increase shades from amber to red at 50 index points.

## Research pathways

The **Research pathway** control applies a published scenario to the current run. The atlas uses a few calendar milestones and illustrative coefficients. It continues to simulate adoption, economic outcomes, and the optional loss-of-control event day by day.

- **AI 2027 · Race** accelerates frontier research from mid-2027 and reaches its superintelligence milestone in mid-2028. Rising frontier capability speeds modeled deployment and raises the chance of the optional hostile AI event. The original forecast also includes a slowdown ending. [Original forecast and Race ending](https://ai-2027.com/race)
- **AI 2040 · Plan A** holds frontier progress steady during the March–October 2029 training pause. Existing AI remains available and can spread. The model represents transparency as a lower chance of loss of control and reversibility as a shorter shock if it occurs. Controlled frontier progress resumes towards the 2040 milestone. From 2033, simulated permit revenue phases in a Citizen’s Dividend, with a separate flow from the Sovereign equity fund. [Original policy proposal](https://ai-2040.com/) · [Policy summary](https://ai-2040.com/summary)

The headline dates are scenario inputs. The authors’ narrative outcomes and economic magnitudes remain separate from the atlas’s calculations. Choosing a research pathway makes the run custom so the existing preset trends retain their meaning.

## Education

The education index compares modeled learning conditions with day zero. Existing poverty and food insecurity limit access to the benefits of AI-assisted learning. Conflict, rising poverty and food insecurity, and hostile AI reduce access and cause lost learning. Investment and public capacity support learning, and the index recovers more slowly than it declines. The coefficients are scenario assumptions. [UNICEF on education in emergencies](https://www.unicef.org/education/emergencies)

## Preset trends

The worker submits a world snapshot every five simulated years when a run starts from an exact preset and its scenario settings stay untouched. An edit stops further contributions from that run. Start a new run with an untouched preset to contribute again. Playback speed and map controls are independent of eligibility.

The **Preset trends** panel compares mean outcomes by preset and simulated year. Each cell reports the number of unique runs that reached that checkpoint and the number with AI-adjusted weights. Counts can vary by year, and runs that keep fixed weights can repeat the same trajectory. These summaries describe contributed simulations. The model version selector displays saved runs from different engine versions. It does not change the active simulation. Version 4 accounts for school disruption and starts collecting its own results. In versions 3 and later, the hostile AI trend shows the share of runs in which the event had occurred by the checkpoint, including runs where the shock has already ended.

The PHP and Node.js backends accept the same `preset-trends.php` requests. They store snapshots and precomputed totals in a private SQLite database. Each snapshot contains a random identifier shared by all checkpoints in the run, the preset, the simulated year, an AI-adjusted flag, and the world metrics. A transaction makes each new checkpoint count once per model version, preset, year, and run. The public endpoint reads only the totals, so the cost of loading trends depends on the number of checkpoints rather than the number of runs. Set `AFTERLABOR_TRENDS_DIRECTORY` to a writable persistent directory outside the web root. PHP defaults to `.config/afterlabor/trends` under the document root’s parent. Node.js defaults to the same relative path under the service account’s home directory. If you have JSONL logs from an earlier release, keep a backup and import them into `trends.sqlite3` before switching the endpoint.

## Architecture and data

- [React, Vite, and the map UI](src/) render the controls, the Equal Earth choropleth, event glyphs, and regional readouts. At startup, the app downloads a compressed copy of the full Natural Earth geometry alongside the interface code. The loader shows download progress when the response includes its size, and the original World Atlas data is available as a fallback.
- [The simulation worker](src/simulation.worker.js) advances one AssemblyScript engine compiled to WebAssembly, with four synchronized instances. These are the active policy path, its no-additional-AI control, the opposite policy path, and that policy’s own control.
- [The engine](engine/model.ts) holds the daily transition, mortality, event, and comparison calculations. The backend relays annual weight reviews. The worker and engine run in the browser.
- [World Bank baselines](src/baselines.json) bundle the most recent available observations in the 2019–2025 window for each input and mapped region. Missing starting indicators use synthetic defaults where applicable. Regions without population observations are omitted from absolute death totals.
- [The data sources catalog](src/sources.js) supplies the in-app **Data sources** modal with links to baseline indicators, cartography, background research, and the sovereign-equity proposal. The production build uses the bundled snapshot without fetching external source data at runtime.
- [The tests](test/) cover the engine, timeline, color scales, and the Node.js backend contract. The provider tests use test responses, so `npm test` runs without an API key.

To refresh the bundled baseline data, install Python 3, `curl`, and the Linux `iso-codes` dataset, then run `python3 scripts/update-baselines.py`. Review the changes to `src/baselines.json` before rebuilding.
