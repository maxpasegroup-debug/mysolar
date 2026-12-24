# Ummukulsu inside the MY SOLAR API

The existing API runs a private Python helper. One long-lived child process handles V-CEO, company setup, public and signed-in customer guidance and Autopilot reviews. The API starts it and closes it on shutdown. The child talks over private pipes. It has no listening port, API key, browser endpoint, database connection or cloud inference dependency.

## Start the application

Install Python dependencies once. The local build was tested with Python 3.14. Run the commands from the repository root. A virtual environment outside the checkout also works on removable drives.

```sh
python3 -m venv "$HOME/.venvs/mysolar-brain"
. "$HOME/.venvs/mysolar-brain/bin/activate"
python3 -m pip install -r brain/requirements.txt
npm run brain:train
npm run brain:train:policy
npm run brain:test
```

Chat, greetings and document answers require the local language model. Install the CPU version of [llama-cpp-python](https://pypi.org/project/llama-cpp-python/) and prepare the weights once. The command below uses the official Linux x86-64 wheel tested locally. On other systems, install the matching runtime in the virtual environment instead.

```sh
python3 -m pip install 'https://github.com/abetlen/llama-cpp-python/releases/download/v0.3.38/llama_cpp_python-0.3.38-py3-none-manylinux2014_x86_64.manylinux_2_17_x86_64.whl#sha256=9a27213ff2b65614f3a25d87cf1721829588ed475650e84ded16a8dedb033426'
npm run brain:prepare
```

The preparation command downloads [Qwen3-1.7B Q8_0](https://huggingface.co/Qwen/Qwen3-1.7B-GGUF) to the ignored `.brain-cache/` directory and verifies its SHA-256 digest. An existing file is verified without downloading it again. The API never downloads models in response to requests. The model, optional runtime and local classifier weights stay out of Git. Keep the cache writable only by trusted operators. The helper can also load the runtime from `.brain-cache/python`.

The same command prepares [HPLT MT v2.0 English to Malayalam](https://huggingface.co/HPLT/translate-en-ml-v2.0-hplt_opus/tree/0bb916b2f78a27109fe3627be237838c8493e57c) by the HPLT project, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It verifies the Marian checkpoint and SentencePiece model, then converts and quantizes the weights to int8 with CTranslate2. The image keeps the converted model, tokenizer and attribution in `.brain-cache/en-ml/`. Existing local installations should update `brain/requirements.txt` dependencies, rerun `npm run brain:prepare` and restart the API. The Docker build does this automatically.

After preparing Qwen, run `npm run brain:train:knowledge` once for [reviewed solar answers](#reviewed-solar-knowledge). Docker handles this during the image build.

Set the following in the server's private development environment. Set `UMMUKULSU_PYTHON` to the absolute path of the virtual environment's Python executable if launching the API outside the activated environment.

```dotenv
SIA_ENABLED=true
SIA_PROVIDER=ummukulsu
UMMUKULSU_LOCAL_LLM=true
SIA_TIMEOUT_MS=25000
```

Use the existing `DATA_ENCRYPTION_KEY` for saved chats. Keep `SIA_SETUP_CHAT_ENABLED` enabled if verified business users need setup chat. Restart the API and refresh existing browser sessions after configuration changes. Use the normal `npm run dev` command or the existing API start command. No additional terminal is required.

When `UMMUKULSU_LOCAL_LLM=false` the helper can still select evidence and verify arithmetic. Chat, welcome and document replies require generation. Setting `SIA_PROVIDER=disabled` disables provider access. Neither setting deletes business records or saved conversations.

## Processing a question

1. `POST /api/public/assistant` accepts a visitor question, an optional previous question and language, or a welcome request. It requires a session and CSRF token and has a rate limit. It has no company access.
2. Authenticated chat uses `POST /welcome` and `POST /messages` under the existing SIA base. Welcome calls contain only the language and workspace type. They never create chat history. A conversation requires explicit provider opt-in.
3. The API checks permissions, company and commercial policy and builds an evidence projection. The classifier selects relevant fields. History can supply recent user questions. Records, server-approved action controls and source links stay separate from generated prose.
4. `server/sia/brain.js` communicates over private pipes with `brain/__main__.py`. `brain/language.py` uses the prepared Qwen weights for conversational replies, greetings, language changes, refusals and voice responses. Reviewed solar explanations come directly from the public library described below. Live facts, verified calculations, owner guidance and retrieved documents can ground other answers. Training utterances are used for routing only.
5. The API checks returned IDs, figures and action claims and rechecks relevant data and permissions before displaying replies. If generation fails or times out the UI can show a status without saving or speaking a substitute reply. Workspace tools, navigation, controls and notices remain application UI. Historical chats are preserved.
6. Model wording can repeat. Generated facts, translations and technical statements may be inaccurate. Native script checks cannot guarantee fluency. Review source material before acting.

## Business workspace knowledge

The dashboard assistant runs Qwen3 locally. MY SOLAR supplies the menu and workflow catalogue, permission checks, record tools, solar library and Autopilot. Questions about the model use the pinned checkpoint name. Questions about solar sources use publishers from the installed library.

At API startup, `server/sia/workspace-model.js` trains a small linear classifier on the names of record types, menu entries, review operations and example requests. These are labelled inputs for routing. The writer generates the reply from current facts. The classifier uses words, word pairs and character trigrams to tolerate changes in phrasing. With the current catalogue it fits 429 examples across 17 labels, including a rejection class. Exact navigation also looks up other screens in `shared/owner-workspace.js`. Restart the API after changing a catalogue definition. This does not fine-tune Qwen or learn from customer chats.

`server/sia/workspace-evidence.js` resolves the selected topic against the current company. The overview displays counts from the same queries as Business overview. The writer receives a priority and destination for advice. Exact menu paths, signed-in company names and planner states are displayed directly from the application. Company names, counts on these cards, routes and record identifiers stay outside the workspace writing prompt. The API repeats access and evidence checks before delivery. If the underlying records change, the owner can ask again for a fresh result.

Ask “Can you help manage my dashboard?” and then “Analyse it”. Try “Where can I record an invoice payment?” or “Prepare an assignment plan”. The last request opens access to the authenticated planner. Opening the drawer never starts a run. The owner can prepare a plan, inspect its assignments and approve or reject it. Scheduling uses the existing explicit Autopilot policy. A generated message cannot enable that policy or approve a task. Automation covers the existing lead assignment, follow-up, project, service and invoice review tools.

Verify the router and permission handling with `node --test tests/workspace-model.test.mjs`. For browser acceptance, build the app and run the following command with local PostgreSQL binaries, Chromium and the prepared model available.

```sh
VCEO_CHAT_BROWSER=1 UMMUKULSU_WRITER_TEST=1 node scripts/verify-postgres.mjs workspace-knowledge.integration.test.mjs
```

Omit `UMMUKULSU_WRITER_TEST` to exercise the database, stale-record check, actions and drawer with a test writer.

## Reviewed solar knowledge

Try “Who is the father of solar?”, “Who built the first selenium solar cell?” and “Who invented the first practical silicon cell?” in a new conversation. These refer to different milestones. The [Open University](https://www.open.edu/openlearn/science-maths-technology/introducing-engineering/content-section-5.5) and [American Physical Society](https://www.aps.org/apsnews/2009/04/bell-labs-silicon-solar-cell) document the distinction.

The [library](../brain/data/solar-library.json) contains 105 original explanations linked to 98 public references reviewed on 24 December 2026. Topics include PV history, cell materials, irradiance, generation, system design, storage, solar heat, ownership, reliability, the environment and selected regional projects and programmes. Most entries are in English. The origins entry also has Hindi and Malayalam text. The global capacity example is explicitly dated to 2025. Coverage is selective and reference links can change.

[Training](../brain/train_knowledge.py) fits a class-weighted ridge regression on 866 unique, authored examples. Each input is a 2,048-dimensional final hidden state from the frozen local Qwen model. The 106 outputs cover the articles plus a class for unrelated prompts. [Inference](../brain/knowledge.py) combines the learned scores with weighted word overlap and defers weak or ambiguous matches. Training reads no private data. The source digest and model format are checked when loading the ignored `brain/solar-knowledge.npz` file.

The [server](../server/sia/solar-knowledge.js) passes only the current question to this model. A returned article ID has to match the local library revision. Node supplies the text and validated HTTPS references. The same route serves guest, customer and owner chat, including DeepSearch. The library label shows the review date. The server does not need a web request for these matches. Explicit web searches, changing prices and time-sensitive questions retain their existing routes. A miss leaves other chat features available. Table and summary requests can reuse the saved explanation in an owner conversation.

### Update and verify

Edit the JSON references, reviewed text and example questions together. Update the review date after verifying the relevant sources. Add difficult unrelated questions to [the negative examples](../brain/data/solar-library-outside.txt) and independent paraphrases to [validation](../brain/data/solar-library-validation.tsv). Keep application records, messages and secrets out of all training files. Run from the project root with the existing Python environment and prepared checkpoint.

```sh
OPENBLAS_NUM_THREADS=1 npm run brain:train:knowledge -- --threads 5
npm run brain:evaluate:knowledge -- --verbose
npm run brain:test:knowledge
npm run brain:test:knowledge -- --audit
node --test tests/solar-knowledge.test.mjs
UMMUKULSU_WRITER_TEST=1 VCEO_CHAT_BROWSER=1 node scripts/verify-postgres.mjs solar-knowledge.integration.test.mjs
```

Validation checks every topic and requires both short history prompts to work before replacing weights. The 115 regression prompts include cases used while improving the implementation. The separate 50-question audit measures routing through the private Qwen worker and the API guards. These checks measure article selection and deferrals. They cannot certify the accuracy of all source material or the behaviour of a different provider on a miss.

Restart the API after retraining so the worker and Node load the same edition. Docker runs the trainer in the solar stage, copies the artifact and verifies a real lookup before completing the build. The existing local model configuration still applies. No additional keys or migrations are needed. To roll back, restore the previous code and model edition together or rebuild the previous image. Saved conversations retain their original answers.

## Solar modelling questions

Questions and previous questions can contain up to 1,200 characters. The API accepts a single-line or multiline prompt and retains the existing validation of control characters, unsafe markup and record inputs.

`server/sia/solar-design.js` identifies engineering studies and keeps their supplied ratings separate from record evidence. The local writer receives the study inputs and missing parameters. A rating must match both the supplied number and its unit. For a requested study the server adds the applicable equations, constraints and inputs still needed. Translation preserves the original equations. Malayalam also translates section titles. Other languages translate the explanatory paragraph.

This is a preliminary model. Numerical optimization, site-specific protection coordination and safety certification require engineering data and review. The existing solar calculator continues to handle supported numerical questions.

## DeepSearch and automatic solar lookups

Select **DeepSearch** beside the owner or setup chat input to enable public research for text questions. The light green double ring marks the active button. Select it again to switch it off. The preference stays on across messages, new chats, opening history and reloading the page. It is scoped to this account and workspace in this browser. If browser storage is disabled the selection lasts for the mounted chat. Other tabs in the same workspace follow preference changes.

Greetings like “hii”, short acknowledgements, supported calculations and workspace commands stay local. Try “What is the James Webb Space Telescope?” for a public search. An immediate “check again” repeats the lookup in that chat. Open a citation to read the original site or expand the source details to inspect excerpts. Saved chats retain cited links.

The local classifier in `shared/chat-intent.js` separates conversational turns such as “Halo who are you” from questions about a topic. “Show those results in a table”, “give more details” and similar follow-ups reuse the public answer from this conversation. The API checks access again and reads the saved sources. The formatter preserves the original check time and links. On a general search it can show an excerpt for each source. For retail results it can filter categories and compare prices or price per watt within the sample. A new topic, private turn or greeting ends the chain. A fresh lookup needs a new question or an explicit retry.

Explicit searches send up to ten topic words (128 characters) to the [Mwmbl web index](https://mwmbl.org/). No key is required. Use only public information. The API rejects common private-record requests, contact details, credentials and links. It never includes dashboard data, cookies, company IDs or conversation history in the index request. The API reads search excerpts from a fixed HTTPS endpoint and never follows result links. Results depend on index coverage and can be incomplete or outdated. The API distinguishes an unavailable index from an empty search. For solar topics, official pages can still supply citations if the index is down.

For brief English questions such as “Who is APJ Abdul Kalam?” or “What is a black hole?”, DeepSearch looks for a complete sentence introducing the subject and filters promotional text and namesakes. If an exact English Wikipedia result ends mid-sentence, the server may request its public article title from the [Wikipedia summary API](https://www.mediawiki.org/wiki/Wikimedia_REST_API). It checks the returned article title, namespace and type and rejects redirects. This optional request has a four-second timeout and sends no chat text. The answer cites up to three relevant sources. If the local writer misses the definition, a checked sentence can appear directly with its citation. If no relevant evidence remains, try a more specific name or check again.

Automatic lookups in owner, setup, visitor and customer chats stay on the solar and retail sources below. Try “What is the latest solar subsidy in Kerala?” Ordinary marketplace searches still use the product catalogue. Private record requests, setup status and document questions retain their existing access checks.

The API enables both lookup modes by default. Set `SIA_WEB_SEARCH_ENABLED=false` and restart the API to disable both. No new database schema or Python packages are required. The Python worker remains offline.

1. `shared/web-search.js` identifies public topics. `server/sia/web-sources.js` chooses up to ten fixed HTTPS pages covering Indian solar programmes, Kerala electricity information and equipment basics. Requests carry no original question, previous messages, cookies, company identifiers or record fields. The API refuses redirects and limits response sizes, concurrent requests and elapsed time. The list needs maintenance as agencies issue new notices. A successful retrieval shows what the selected pages published and cannot establish that the search covered every subsequent amendment.
2. Public pages can be reused for three minutes within one process. The retrieval timestamp belongs to the page. The check timestamp belongs to the search. A missing publication date remains unknown. A failed retrieval is never presented as confirmation of a fact.
3. `server/sia/web-ranking.js` scores passages with BM25 and weighs authority, freshness, relevance, agreement and completeness at 35%, 25%, 20%, 15% and 5%. The comparison applies to matching subsidy amounts, capacities and jurisdictions from distinct publishers. Agreement on an amount does not establish that applications are open. Conflicts show both passages. Other topics can have limited corroboration.
4. The existing document worker reads up to four ranked excerpts within its token budget. The API checks citations, quantities, wording and application restrictions. Unverified output is discarded. The user sees labelled excerpts when evidence is available and generation cannot be verified. With no usable evidence, the UI shows a retryable error. No page content can trigger record actions. Chat retrieval does not update model weights.
5. Clients can request `Accept: application/x-ndjson` on the existing POST endpoints. Only web lookups stream progress. Each event has a type of `progress`, `result` or `error`. A final result follows the access recheck. Normal JSON clients still work. Source metadata is saved with the owner's encrypted reply under the existing visibility and retention rules.

### Retail prices

Try “What is the current market rate for solar products?”, “per watt?” and “what about 550 W?” in the same owner chat. “Give individual solar panel rates per watt as a table” works as a standalone question. Short refinements can use only the previous public topic in that chat.

`server/sia/web-prices.js` reads fixed public Indian retail collection pages at [Waaree](https://shop.waaree.com/solar-module/), [Loom Solar](https://shop.loomsolar.com/collections/solar-panels) and [UTL](https://www.upsinverter.com/utl/product-category/solar-pcu/on-grid-pcu/). No user text goes to those pages or the wider index for these lookups. The parser checks the currency, product title, seller link and available purchase action or stock status on the same product card. It skips bundles and ambiguous prices. A panel must have one unambiguous wattage. The server divides the price in paise by rated watts and rounds to the nearest paise per watt. The table links each row to the original listing. Portable and flexible panels are excluded when matching fixed panels are available. Ratings below 400 W are summarized separately from larger panels.

These are online listing samples in INR. Prices are cached for up to two minutes and can vary by seller, location, date, delivery and installation. A saved reply retains the prices from that check. Missing categories and failed lookups are reported. Never substitute a guessed price or a general web excerpt. Sellers can change their markup, so retest the parsers when live coverage drops.

### Optional Google website index

For active owner chats, an administrator can also configure a [Google public website search engine](https://docs.cloud.google.com/generative-ai-app-builder/docs/reference/rest/v1/projects.locations.collections.engines.servingConfigs/searchLite). Use a global website engine covering the approved official domains in `server/sia/web-google.js`. Supply `SIA_GOOGLE_SEARCH_PROJECT`, `SIA_GOOGLE_SEARCH_ENGINE` and `SIA_GOOGLE_SEARCH_KEY` in the server secret store and set `SIA_GOOGLE_SEARCH_ENABLED=true` after reviewing billing and quotas. Never put the key in the browser. Leave this switch off to avoid Google requests. No Google credentials are required for the direct sources.

Only approved topic keywords and a recognized state name may be sent to Google. Eligible results are labelled as search excerpts. Indexed links are never fetched automatically. A missing key or an unavailable index leaves direct retrieval available. Guest, customer and setup chats do not use the Google connector.

### Verification

Run these from the repository root. The browser checks need a built client, Chromium and its driver. The last three commands require the local model. The two live web checks contact external sites using synthetic test questions and an isolated test company.

```sh
node --test tests/vceo-web-*.test.mjs tests/solar-design.test.mjs
node scripts/verify-postgres.mjs vceo-web.integration.test.mjs
VCEO_CHAT_BROWSER=1 node scripts/verify-postgres.mjs vceo-web.browser.test.mjs customer-web.browser.test.mjs vceo-prices.browser.test.mjs
VCEO_CHAT_BROWSER=1 UMMUKULSU_WRITER_TEST=1 node scripts/verify-postgres.mjs solar-design.integration.test.mjs
VCEO_CHAT_BROWSER=1 UMMUKULSU_WEB_LIVE_TEST=1 node scripts/verify-postgres.mjs vceo-web.browser.test.mjs
VCEO_CHAT_BROWSER=1 UMMUKULSU_WEB_LIVE_TEST=1 node scripts/verify-postgres.mjs vceo-prices.browser.test.mjs
```

## Train the solar model

The 1,340 authored examples in [skills.py](../brain/skills.py) and [support.tsv](../brain/data/support.tsv) cover English, Malayalam and common Latin spellings of Malayalam. They include out-of-scope examples and business questions so that the solar classifier can learn when to defer. The training command reads only repository examples. It has no step for importing private chats or customer records.

With the local weights and runtime above installed, run the following in the same environment.

```sh
python3 -m pip install -r brain/training-requirements.txt
OPENBLAS_NUM_THREADS=1 npm run brain:train:solar -- --threads 6 --benchmark
```

The trainer verifies the pinned model, computes frozen final-token states and checks the first new batch against single-sequence inference. It caches activations for authored prompts in `.brain-cache/training-states.npz`. Remove the cache before changing model runtimes or embedding logic. The `--benchmark` flag also refits both models on five grouped folds. Use `--threads` to tune the feature extraction step. On the development Ryzen 5 7535HS, six CPU threads gave the best measured throughput among 6, 8, 10 and 12. No CUDA device was available to this run.

The [trainer](../brain/train_adapter.py) selects one unique output token per label from the frozen Qwen projection. It learns a rank-32 low-rank update on those 52 logits using class-weighted cross-entropy and Adam with 220 mini-batches. The two matrices have 2,048 × 32 and 32 × 52 entries for **67,200** learned parameters. The 1.7B base model stays frozen. These weights affect topic selection only. The file cannot be loaded as a general text-generation adapter.

The training command writes `brain/model.npz` and `brain/solar-adapter.npz` using individual atomic replacements. Restart the API to load the pair. The server logs `Ummukulsu solar adapter loaded.` when ready. A missing or incompatible adapter leaves the fast path and base writer available. The model files and cache are local build artifacts. Recreate them on a new host. Use a matching pair of backed-up artifacts and source code for rollback.

## Routing and computational cost

| Path | Runtime cost | Scope |
| --- | --- | --- |
| Frozen Qwen causal attention | O(N² × d) for the attention interaction | N counts model tokens and d is hidden width. Projection and feed-forward work also contribute. The topic encoder admits questions up to 200 characters and 128 tokens including the topic suffix. |
| [Diagonal state-space encoder](../brain/experts.py) | O(N × d) work and O(d) recurrent state | N counts normalized words. The two fixed decay rates are 0.72 and 0.98. The state has d = 3,294 floats. The tokenizer also holds O(N) words. This is a small custom recurrence with fitted linear readouts. It does not use Mamba. |
| Sparse solar specialists | O(1) active count with K ≤ 2, O(N) expected total routing, O(K × d × 5) readout | Each word has up to two indexed cues. Each cue maps to up to two learned expert IDs. Only the strongest two candidate groups survive the scan. Each selected group scores five topics. Storage grows with the number of experts. |

The expert bank runs outside Qwen. It uses hard selection among scores of the active heads. Its constant bound is on the number of heads read per question. Reading an entire input takes time proportional to its length. A question above 200 characters skips the optional topic adapter. The language model still generates the answer. If the request exceeds the available context, the writer drops older questions first and rejects a request that still cannot fit. The existing helper input contract still limits chat prompts to 1,200 characters. Explicit translation uses its own limits.

On this CPU the standalone specialist benchmark used two heads and 3,294 state floats at each length. Median times for 32, 64, 128, 256 and 512 pretokenized words were 0.28, 0.49, 0.95, 1.86 and 3.69 ms across 50 trials. These synthetic lengths include workloads beyond the chat limit. On short repeated prompts the full frozen forward pass took about 233, 422, 787 and 1,534 ms for 16, 32, 64 and 128 model tokens, respectively, using three warm trials per length. The corresponding theoretical causal pair counts are 136, 528, 2,080 and 8,256. Forward timings include tokenization, projections and other layers. Neither measurement represents end-to-end chat latency.

## Verified solar calculations

The private Python worker also runs a small learned policy over 16 fixed arithmetic operations. It can use the fast classifier installation alone. Training needs NumPy and Pydantic. Run `OPENBLAS_NUM_THREADS=1 npm run brain:train:policy` from the repository root and restart the API. This command trains, evaluates and atomically replaces the ignored `brain/solar-policy.npz`. An absent or out-of-date policy gives the legal operations equal priority. No transformer weights change during this job.

| Try in chat | Expected response |
| --- | --- |
| What is the total rating of 12 panels of 550 W? | 6.6 kWp |
| How many 550 W panels for 5 kW? | 10 panels, rated at 5.5 kWp together |
| 10 panels of 500 W with 4 peak sun hours and 20% losses | About 16 kWh for one day |
| How many 550 W panels for 600 kWh over 30 days with 5 peak sun hours and 20% losses? | 10 panels after rounding up |
| What is the specific yield for 6500 kWh from 5 kWp? | 1300 kWh/kWp for the specified period |
| Compare solar quotes ₹2,50,000 for 5 kW and ₹3,30,000 for 6 kW | ₹50/W and ₹55/W |
| Difference between solar quotes ₹2,10,000 and ₹2,00,500.25 | ₹9499.75 |

The [API parser and independent verifier](../server/sia/solar-math.js) recognize a limited set of units in English and Malayalam. For supported questions they use the numbers in the user's question. A saved business chat can complete a matching clarification with one missing value on the very next turn. For example, ask “How many panels for 5 kW?” and reply “550 W”. This uses the last authorized question and checks which clarification was actually shown. It never copies numbers from an earlier answer. Rephrase unfamiliar wording with explicit values and units. A supported calculation can still be the wrong interpretation of a question. Check the displayed assumptions.

The simplified estimate multiplies panel rating in kW, peak sun hours per day, days and the fraction of energy retained. For example, 10 × 500 W = 5 kW. Multiplying 5 kW by 4 equivalent hours and 0.8 gives 16 kWh. The forward estimate assumes one day and zero losses if absent. Inverse estimates require a daily energy target or an explicit period. Use up to 366 days, positive ratings, an explicit panel wattage for panel counts and losses between zero inclusive and 100% exclusive. Keep inputs below one billion in each unit with up to three decimal places. The [SAM design reference](https://samrepo.nlr.gov/help/pvwatts_system_design.html) explains nameplate capacity and system losses. The [SAM yield definition](https://samrepo.nlr.gov/help/mtp_kwhkwyear1.html) uses energy divided by rated DC capacity. These planning estimates omit site-specific weather, shading, electrical limits and installation constraints. They do not certify a design, compare vendor quality or predict savings.

### Training and inference

1. [The trainer](../brain/train_policy.py) creates 11 problem structures with synthetic numeric inputs. Worked programs specify operation sequences. Their outputs must pass separate answer formulas before they become supervised training examples. A vector marks which quantities are available and which goal was requested. A 48-unit hidden layer and a softmax over actions use 1,936 fitted parameters. Backpropagation optimizes cross-entropy with AdamW.
2. Reward training samples 12 programs for each problem at each update, using 48 updates. Correct final answers earn one, illegal or unsuccessful programs earn zero. A group-relative policy gradient subtracts the group's mean reward. A KL penalty anchors the policy to its supervised checkpoint. The training loop uses no company information, saved chats, customer messages or hosted inference.
3. [The solver](../brain/solar_math.py) uses deterministic best-first search over a dependency graph. Each action introduces one new quantity. It conditions the policy's probabilities on the observed availability of every required unit. Infeasible transitions have zero likelihood. High entropy increases the candidate limit from two to four. Search stops after at most 96 distinct states. The solver uses exact fractions and rejects inconsistent candidate results.
4. The calculation call returns numeric ratios. The API verifies them independently before requesting an explanation from the same model as chat. It rejects missing results or incorrect units. For missing values, the API stores a structured marker and reparses the question with the new quantity.

### Local policy benchmark

The evaluation uses 100 new draws of numeric inputs per structure. These are the same 11 structures used for training. The policy sees the available units and target, so changing the numbers tests the arithmetic and its edge cases. This benchmark does not measure natural-language comprehension or generalization to new formulas.

| Policy | Correct single greedy program | Correct single sampled program | Verified search | Mean expanded states |
| --- | --- | --- | --- | --- |
| Uniform search | — | — | 1,100/1,100 | 6.91 |
| Supervised | 1,100/1,100 | 1,065/1,100 | 1,100/1,100 | 5.18 |
| After verifiable rewards | 1,100/1,100 | 1,090/1,100 | 1,100/1,100 | 5.36 |

The reward stage improved the sampled result on this seed. It did not increase verified accuracy and slightly increased search work compared with the supervised policy. The deployed chat uses deterministic search. Use `npm run brain:test` and `UMMUKULSU_BRAIN_TEST=1 node --test tests/solar-math.test.mjs` to test gradients, constraints, input parsing, forged results and the real worker.

## Document intelligence

**Talk to Ummukulsu** opens chat directly. Use the history icon in the chat header to revisit a conversation. Active company owners with access can select the **Document library** icon in the same header or open `/distributor/vceo?view=documents`. Choose a file, choose a category and upload it. The uploaded source becomes the selected document. Clear its selection to search the library. Ask a specific question, such as “What is the maximum input voltage of the KX-100 inverter?” Open a citation to inspect the text and its original location. With one file selected, “Summarize this document” retrieves up to four sampled locations for highlights. It can miss other sections.

| Format | Citation | Extraction limits |
| --- | --- | --- |
| PDF | Original page number | Text layer only, up to 500 pages. Run OCR on image scans first. |
| DOCX | Paragraph or table row | Visible main document text, including table headings where detected. |
| XLSX | Worksheet and row | Visible scalar cells, common percentage formats and detected headings. Hidden rows, formula cells and cached formula results are omitted. Dates and unusual formats can appear as stored numbers. |
| CSV | Row | UTF-8 or UTF-16 with byte order mark. Supports comma, tab, pipe and semicolon separators. |
| TXT | Line | UTF-8 or UTF-16 with byte order mark. |

The library accepts technical manuals, product datasheets, installation documents, engineering standards and other references. Import only material the company is authorized to use. The library cannot check whether a standard is current, certify compliance or assess electrical safety. Have a qualified person review the applicable edition, equipment and site conditions.

### Retrieval and generation

1. `server/controllers/sia/documents.js` checks the session, owner role, company, membership and Virtual CEO entitlement. File import, model generation and database writes are separated. Permission checks repeat before committing a new index and before releasing an answer. A source removed during inference cannot supply the returned answer.
2. `server/sia/document-reader.js` validates the envelope and invokes the scanner where required. A short-lived Python process reads bytes from a private pipe and emits text only. It gets no service credentials. Concurrency, time and output size are bounded. Linux also enforces CPU and address-space limits. The reader never executes spreadsheet formulas, follows external links or imports attachments from other workspaces.
3. `server/sia/document-search.js` splits long passages into overlapping sections within the original page, paragraph, row or line. Names, locations and text are encrypted using the existing data key. A PostgreSQL GIN index contains membership-specific keyed terms. This protects readable text while preserving equality and frequency patterns within that scope. A data key change requires an explicit migration or re-import.
4. Retrieval uses a sparse term index with solar synonyms, identifiers, coverage and phrase matching. Include the exact model or standard revision when it matters. Paraphrases, different languages, fragmented tables and scanned pages may produce incomplete matches. The same local model used by chat receives the question and up to four retrieved excerpts within its context limit. It has no tools or action permissions in this mode.
5. The API checks citation numbers, supporting words, quantities, units and negation. This is a conservative filter, not a proof of correctness. Only a verified model response supplies an answer. Otherwise the library displays a status and any matching passages separately. The owner can inspect the actual source text in every supported answer.

### Operations

Apply `067_ummukulsu_document_library.sql` with the repository migration runner. Install the packages pinned in `brain/requirements.txt` for the Python executable selected by the API. The owner account requires a working `DATA_ENCRYPTION_KEY` and Virtual CEO access. Local generation uses the same `UMMUKULSU_LOCAL_LLM` configuration as chat. No separate model service or hosted AI key is required.

The library has its own 50-document limit per company and a separate derived index allowance using `FILE_QUOTA_BYTES`. Individual imports allow up to 8 MiB, one million extracted characters and 25,000 source locations or passages. The original binary is discarded. The library retains encrypted text, file metadata and term postings until deletion. Deleting a document cascades to its index rows. Existing backups and minimal audit events remain subject to normal retention. Questions and answers are transient and are excluded from chat history. Upload only private owner references. Existing customer, finance, HR and project attachments are never indexed implicitly.

Production imports require the approved scan gateway used by secure uploads. For local development and tests only, if the scanner is entirely unset, a loopback app, API peer and database may use bounded text extraction on trusted fixtures. This path does not perform antivirus scanning. A configured scanner failure always blocks import. The development exception does not change the existing attachment or personnel upload endpoints.

The API base is `/api/companies/current/sia/documents`. GET lists the current library. POST accepts `name`, `category` and base64 `content`. POST `/ask` accepts `question` and an optional `documentId`. It returns `answer`, `mode` and numbered `sources`. DELETE `/:id` permanently removes the selected source and its index. These routes use existing session, company and CSRF headers.

```sh
npm run brain:test
node --test tests/document-intelligence.test.mjs
node scripts/verify-postgres.mjs document-intelligence.integration.test.mjs
UMMUKULSU_WRITER_TEST=1 node scripts/verify-postgres.mjs document-intelligence.integration.test.mjs
VCEO_CHAT_BROWSER=1 UMMUKULSU_WRITER_TEST=1 node scripts/verify-postgres.mjs document-intelligence.browser.test.mjs
```


## Autopilot and permissions

**What needs attention in Autopilot?** still opens the read-only summary of reminder rules, pending jobs and failed deliveries. The existing reminder worker retains its own approval, opt-out and delivery checks. Chat has no write tools.

### Owner setup

1. Apply `066_ummukulsu_autopilot.sql` through the normal migration runner in the intended development database. Prepare the local writer as described above. Keep the existing data encryption key available.
2. Open **Autopilot → Automations → Set up** at `/distributor/vceo?view=automation`. All companies start paused. The active owner needs the existing Virtual CEO, team, CRM and projects features, role permissions and commercial access. No new billing product is provisioned by this migration.
3. Pick a priority, eligible sales team and limits. Start with **Review first**. **Prepare plan** always requires an owner decision before execution. The same proposals appear in **Virtual CEO → Decisions & approvals**. An empty sales list allows only owner review tasks.
4. **Automatic assignments** authorizes scheduled lead assignments, due follow-up dates and internal tasks within that policy. Any plan containing a service, project or invoice case waits for the owner. Approval on such a case only creates an internal review task for the owner. No payments, outbound customer messages, hiring decisions, safety certifications or changes to service coverage are available.
5. **Pause** cancels pending and in-progress proposals. Existing assignments and tasks remain in the business records. Editing a policy also invalidates outstanding proposals. After access is lost the scheduler pauses the policy when it observes the restriction. Re-approval is required to restart a paused policy.

### Decision and execution path

- The API checks due policies once per minute, up to three companies per pass. Each enabled policy is due every 30 minutes. The owner can request a plan immediately. The timer runs inside the API process. Initiating a plan requires an active owner, enabled local provider, a valid policy and current company access.
- `server/automation/intelligence.js` checks effective employee permissions, commercial access, workloads, recorded absences, half-days, ownership, customer continuity and recent assignments. Staff with a recorded territory require an exact case-insensitive match to a comma-separated part of the lead location. Missing attendance means there is no recorded absence. The system cannot verify physical presence, travel time or shift availability. Staff selection is limited to 30 people from the first 250 memberships checked. Planning and revalidation each load fresh permissions and workloads for the selected staff only. Separate assignment permissions from approval of a customer site.
- The API shortlists at most eight eligible choices, one customer per lead case. Only bounded metrics, categorical values and temporary indexes reach the planner. No names, source text, database identifiers or commands enter it.
- `brain/autopilot.py` scores choices with the locally installed Qwen3-1.7B model. For multiple choices the planner averages next-token scores from two opposite candidate orders. Only matching initial tokens are reused between the two passes. The context is reset after each decision. A single candidate uses a yes/no model decision. The planner compares model evidence with deferral and searches valid ordered combinations of up to three distinct cases and employees, considering urgency, focus, waiting time and routing fit. There is no rule-only execution fallback. These scores guide prioritization and are not calibrated success probabilities.
- `server/automation/autopilot.js` releases database locks during inference, then rechecks permissions, eligibility, source revisions, policy, daily capacity and the exact proposed assignment under a company lock. The same revalidation applies on approval. Plans expire in 24 hours, planning leases in two minutes. Requests are idempotent by company and request ID. Redundant scheduled scans of unchanged idle, deferred or rejected work are suppressed for up to 12 hours.
- `server/automation/executive-tools.js` applies each plan in one transaction. It rechecks the source, assigns eligible leads, sets the follow-up date, creates and verifies internal tasks and records AI-attributed history and receipts. The monitor closes the tracking entry when a task is completed or cancelled and flags blocked or overdue work once to the owner. An execution receipt means a task was created. The assignee remains responsible for performing it.
- A busy, missing or malformed model response cannot authorize new work. Review a failed run in **Activity**. Check the provider and refresh or prepare a new plan. A pending plan is never approved by a timeout. Check scheduled throughput and latency on the intended host before scaling beyond this single-writer design.

### Forecasts, memory and corrections

Ask **What should we prioritize next week?**, **Weekly forecast**, **Why?** or **What did Autopilot do?**. The last question reads actual task outcomes from the last 30 days. The executive briefing displays current counts and estimates separately. An optional English model recommendation uses aggregate signals and is omitted if unavailable, rejected or stale. It never executes a command.

The next seven days use four to eight complete seven-day windows in Asia/Kolkata, excluding the current day. A simple average and an exponential average with weight 0.5 are compared by rolling historical mean absolute error. The error displayed is rounded up. Zero-only or short histories have no forecast. Confirmed order value measures orders in rupees. It does not measure cash received. The workload gap assumes the historical rate of completions continues and compares it with tasks already due or due during the window. Changes in demand, staffing and data completeness can change these estimates.

**Activity** accepts one editable rating per assignment. A smoothed match preference starts with two positive and two negative observations and updates from the owner's latest 400 ratings by task type and employee. Routing fit blends open capacity (45%), this preference (35%) and rotation (20%). It measures the match to the routing policy, never an employee's professional performance.

**Saved answers** holds up to 50 encrypted question-and-answer pairs per owner and company. Saving the same question replaces the answer and increments its revision. A matching entry can supply owner-approved context for generation. The API never directly substitutes a stored answer for a model reply. General guidance cannot grant authority. Live metrics, permissions and action receipts come from the server. Use **Forget** to delete an entry. Old chat turns containing an answer have their own history controls. Corrections update retrieval and routing preferences without retraining the base model.

The five `executive_*` tables store policy, plan snapshots, receipts, feedback and encrypted guidance. Operational history includes business identifiers, record titles and employee display names. Treat it as company data in backups and retention procedures. The activity view shows the latest 20 runs. Stored run history is not automatically purged.

### Local verification

Run the following with the prepared Python environment, PostgreSQL utilities and browser test dependencies available. The PostgreSQL harness creates disposable local clusters. The writer checks require prepared weights.

```sh
UMMUKULSU_WRITER_TEST=1 npm run brain:test
node --test tests/autopilot.test.mjs
node scripts/verify-postgres.mjs autopilot.integration.test.mjs autopilot-routing.integration.test.mjs
UMMUKULSU_WRITER_TEST=1 node scripts/verify-postgres.mjs autopilot.integration.test.mjs
UMMUKULSU_WRITER_TEST=1 node scripts/verify-postgres.mjs autopilot-routing.integration.test.mjs
VCEO_CHAT_BROWSER=1 node scripts/verify-postgres.mjs autopilot.browser.test.mjs
```


Public landing-page guidance stays in the browser. Signed-in customers can ask solar questions in the support bubble. Catalogue searches and personal record lookups keep their existing authorization.

## Local tools

- Company listing drafts use approved fields. Review generated text before publication. The service no longer adds filler wording to reach a fixed length.
- Explicit translation sends only the selected message and target language to the local worker. English to Malayalam uses a separate CPU translation model loaded on first use. It preserves list markers and source references, checks numbers and retries with amounts held fixed if necessary. The original reply stays in history. Other language pairs use the existing chat model. Translation can still be inaccurate, particularly for names, technical terms and mixed languages.
- Server voice input requires the local Whisper installation in the [voice setup](UMMUKULSU_AI_MASTER_BLUEPRINT.md#conversation-and-voice). Browser recognition requires on-device processing, and playback uses the server voice or a local browser voice. Prepare playback files separately with `npm run voice:download`. See [voice models](VOICE_MODELS.md).
- The API has no hosted inference fallback. Model files and runtime dependencies are downloaded only during setup. No hosted inference bill is required. Server memory, CPU, storage and hosting still cost money.

## Capacity and maintenance

A loaded helper uses approximately 2 GB of resident memory on the development machine. Each API process loads one copy. Inference runs serially. Up to four jobs, including the running job, are admitted at a time. Loading and queue time count toward the deadline. Check memory and latency with real traffic before rollout.

The API's existing health checks cover the application and database. The Python helper has no HTTP health URL. Check the tests below to verify actual inference. For a new development machine, prepare dependencies and weights before enabling chat. Any future deployment requires Python, its dependencies and access to the prepared weights on the same host as the API.

## Extend and verify

Add synthetic topic examples in `brain/data/support.tsv` or `brain/skills.py`. The training set is authored from the MY SOLAR workflows and public guidance. It contains no imported customer conversations or private business data. Keep new evaluation queries separate from training and review the expected answers with a domain expert. Run `npm run brain:train:solar` and restart the API after changing examples, feature logic or the expert bank. Use `npm run brain:train` for lightweight-only installations. Missing classifier weights trigger in-memory training. A stale fingerprint requires retraining.

```sh
npm run brain:test
npm run brain:evaluate
OPENBLAS_NUM_THREADS=1 npm run brain:benchmark
OPENBLAS_NUM_THREADS=1 npm run brain:evaluate:solar -- --benchmark
OPENBLAS_NUM_THREADS=1 npm run brain:scaling -- --attention
UMMUKULSU_BRAIN_TEST=1 UMMUKULSU_ADAPTER_TEST=1 node --test tests/ummukulsu-brain.test.mjs
UMMUKULSU_BRAIN_TEST=1 node --test tests/ummukulsu-brain.test.mjs
UMMUKULSU_WRITER_TEST=1 node --test tests/ummukulsu-brain.test.mjs
UMMUKULSU_WRITER_TEST=1 node --test tests/sia-translate.test.mjs
UMMUKULSU_WRITER_TEST=1 VCEO_CHAT_BROWSER=1 npm run test:localdb -- vceo-malayalam.browser.test.mjs
UMMUKULSU_WRITER_TEST=1 npm run test:localdb -- sia-setup-chat.integration.test.mjs
UMMUKULSU_BRAIN_TEST=1 npm run test:localdb -- ummukulsu-brain.integration.test.mjs
UMMUKULSU_WRITER_TEST=1 npm run test:localdb -- ummukulsu-brain.integration.test.mjs
```

The writer test loads the real language model and checks concurrent answers across roles. The integration test uses a temporary PostgreSQL database and needs the repository's PostgreSQL test binaries or an explicit `POSTGRES_BIN` directory. Set `VCEO_CHAT_BROWSER=1` and `BROWSER_EXECUTABLE` to the Chromium path after `npm run build` to test a dashboard conversation.

## Quality baseline and release gates

The [offline workflow](../.github/workflows/ummukulsu.yml) trains and tests the fast classifier and specialists without model downloads, credentials or a web app. The real adapter checks require prepared weights. The following results cover topic selection. They measure neither the factual correctness of a generated response nor the success of a business action.

| Grouped five-fold results | Fast model with specialists | With topic adapter |
| --- | --- | --- |
| Correct decisions including abstentions | 801 / 1,340 | 889 / 1,340 |
| Correct topic among all answered questions | 647 / 843 (76.7%) | 726 / 861 (84.3%) |
| Correct topic among answered solar questions | 429 / 562 (76.3%) | 508 / 604 (84.1%) |
| Correct topic among all solar questions | 429 / 810 (53.0%) | 508 / 810 (62.7%) |
| Unrelated questions incorrectly answered | 16 / 170 | 7 / 170 |

The evaluation groups matching normalized word sequences and refits on the other four folds. It reuses the fixed vocabulary rules and frozen states. Of 810 solar questions, the adapted route answered 604, missed the intended topic on 96 of those and deferred 206. Results assume the adapter is ready with no concurrent writer. They estimate performance on these authored examples only.

Separate regression suites produced 106 / 106 correct decisions on the original checks, 39 / 46 on `solar-checks.tsv` and 33 / 40 on `solar-validation.tsv` using the adapter. The long route passed 16 / 16 checks in `solar-long.tsv`. These cases informed refinements and should be treated as regression tests. Before any wider rollout, collect independently reviewed, consented or synthetic test cases, review incorrect topics and off-scope decisions, and repeat latency and memory checks alongside voice and normal traffic. Keep sensitive tasks under existing application controls.
