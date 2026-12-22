# Ummukulsu inside the MY SOLAR API

The existing API runs a private Python helper. One long-lived child process handles V-CEO, company setup, signed-in customer guidance and Autopilot reviews. The API starts it and closes it on shutdown. The child talks over private pipes. It has no listening port, API key, browser endpoint, database connection or cloud inference dependency.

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

To include the optional local language model, install the CPU version of [llama-cpp-python](https://pypi.org/project/llama-cpp-python/) and prepare the weights once. The command below uses the official Linux x86-64 wheel tested locally. On other systems, install the matching runtime in the virtual environment instead.

```sh
python3 -m pip install 'https://github.com/abetlen/llama-cpp-python/releases/download/v0.3.38/llama_cpp_python-0.3.38-py3-none-manylinux2014_x86_64.manylinux_2_17_x86_64.whl#sha256=9a27213ff2b65614f3a25d87cf1721829588ed475650e84ded16a8dedb033426'
npm run brain:prepare
```

The preparation command downloads [Qwen3-1.7B Q8_0](https://huggingface.co/Qwen/Qwen3-1.7B-GGUF) to the ignored `.brain-cache/` directory and verifies its SHA-256 digest. An existing file is verified without downloading it again. The API never downloads models in response to requests. The model, optional runtime and local classifier weights stay out of Git. Keep the cache writable only by trusted operators. The helper can also load the runtime from `.brain-cache/python`.

Set the following in the server's private development environment. Set `UMMUKULSU_PYTHON` to the absolute path of the virtual environment's Python executable if launching the API outside the activated environment.

```dotenv
SIA_ENABLED=true
SIA_PROVIDER=ummukulsu
UMMUKULSU_LOCAL_LLM=true
SIA_TIMEOUT_MS=25000
```

Use the existing `DATA_ENCRYPTION_KEY` for saved chats. Keep `SIA_SETUP_CHAT_ENABLED` enabled if verified business users need setup chat. Restart the API and refresh existing browser sessions after configuration changes. Use the normal `npm run dev` command or the existing API start command. No additional terminal is required.

Set `UMMUKULSU_LOCAL_LLM=false` to keep only the lightweight model. To disable model inference entirely, set `SIA_PROVIDER=disabled` and restart the API. These changes preserve business records and existing chats.

## Processing a question

1. Node checks the session, company or customer scope, permissions, feature access and rate limits. Existing application services handle named records, drafts and approval requests.
2. `server/sia/ummukulsu.js` prepares eligible metrics for company questions. The helper receives the question, language, up to six same-provider questions or topic summaries, and the current approved metrics. It receives no company metrics during setup and customer guidance. Existing non-chat evidence selection uses a separate mode that receives text excerpts and returns only evidence IDs.
3. `server/sia/brain.js` correlates messages with request IDs, caps requests at 64 KiB and responses at 32 KiB, and allows at most 16 outstanding turns per process. The child receives a restricted environment. Neither input nor generated text is logged by the helper. Each request has a deadline. If the process fails, pending requests fail closed and a later request can restart it after a short delay.
4. The fast classifier fits 674,960 weights from word, character, word-pair and vocabulary features. It recognizes 52 labels including business, support and out-of-scope requests. The six specialist readouts contribute 98,820 more fitted weights for 30 public solar topics. They can help resolve ambiguous short questions. A follow-up can carry the previous topic or period forward. Figures come from the current turn.
5. For an eligible short question without attached evidence, an idle writer can use the local topic adapter to refine the answer. The adapter receives just the current question, no prior turns, projections or tools. It can select a public skill or decline. A separate use of the same frozen writer can rephrase selected English explanations under lexical and figure checks. Busy, unavailable, rejected and timed-out inferences fall back to the fast result. The inference deadline is at most six seconds for chat. Business records and actions use the existing application code.
6. Node verifies the answer, source IDs and figures, then rechecks access and source data before display. Only the existing API owns history and authorization. Local requests count toward general usage. No hosted provider is used.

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

The expert bank runs outside Qwen. It uses hard selection among scores of the active heads. Its constant bound is on the number of heads read per question. Reading an entire input takes time proportional to its length. A question above 200 characters skips both transformer chat paths. A weak long-question match may fall through to a fast business intent or clarification. The existing helper input contract still limits chat prompts to 1,200 characters. Explicit translation uses its own limits.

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
| Compare solar quotes ₹2,50,000 for 5 kW and ₹3,30,000 for 6 kW | ₹50/W and ₹55/W, with a reminder to check scope |
| Difference between solar quotes ₹2,10,000 and ₹2,00,500.25 | ₹9499.75 |

The [API parser and independent verifier](../server/sia/solar-math.js) recognize a limited set of units in English and Malayalam. For supported questions they use the numbers in the user's question. A saved business chat can complete a matching clarification with one missing value on the very next turn. For example, ask “How many panels for 5 kW?” and reply “550 W”. This uses the last authorized question and checks which clarification was actually shown. It never copies numbers from an earlier answer. Rephrase unfamiliar wording with explicit values and units. A supported calculation can still be the wrong interpretation of a question. Check the displayed assumptions.

The simplified estimate multiplies panel rating in kW, peak sun hours per day, days and the fraction of energy retained. For example, 10 × 500 W = 5 kW. Multiplying 5 kW by 4 equivalent hours and 0.8 gives 16 kWh. With no period or losses supplied, the forward estimate uses one day and zero losses and displays both. Inverse estimates require a daily energy target or an explicit period. Use up to 366 days, positive ratings, an explicit panel wattage for panel counts and losses between zero inclusive and 100% exclusive. Keep inputs below one billion in each unit with up to three decimal places. The [SAM design reference](https://samrepo.nlr.gov/help/pvwatts_system_design.html) explains nameplate capacity and system losses. The [SAM yield definition](https://samrepo.nlr.gov/help/mtp_kwhkwyear1.html) uses energy divided by rated DC capacity. These planning estimates omit site-specific weather, shading, electrical limits and installation constraints. They do not certify a design, compare vendor quality or predict savings.

### Training and inference

1. [The trainer](../brain/train_policy.py) creates 11 problem structures with synthetic numeric inputs. Worked programs specify operation sequences. Their outputs must pass separate answer formulas before they become supervised training examples. A vector marks which quantities are available and which goal was requested. A 48-unit hidden layer and a softmax over actions use 1,936 fitted parameters. Backpropagation optimizes cross-entropy with AdamW.
2. Reward training samples 12 programs for each problem at each update, using 48 updates. Correct final answers earn one, illegal or unsuccessful programs earn zero. A group-relative policy gradient subtracts the group's mean reward. A KL penalty anchors the policy to its supervised checkpoint. The training loop uses no company information, saved chats, customer messages or hosted inference.
3. [The solver](../brain/solar_math.py) uses deterministic best-first search over a dependency graph. Each action introduces one new quantity. It conditions the policy's probabilities on the observed availability of every required unit. Infeasible transitions have zero likelihood. High entropy increases the candidate limit from two to four. Search stops after at most 96 distinct states. The solver uses exact fractions and rejects inconsistent candidate results.
4. The worker receives only the model identifier, mode, typed inputs and goal. It can return only numeric ratios. The API independently recomputes the answer with scaled integers and verifies both the ceiling and minimality of panel counts. It formats the results itself, rounding only for display. Unexpected keys, unsupported operations, extra answers and wrong results are rejected. Existing citation checks still apply to ordinary record summaries. No calculator action writes a business record.

### Local policy benchmark

The evaluation uses 100 new draws of numeric inputs per structure. These are the same 11 structures used for training. The policy sees the available units and target, so changing the numbers tests the arithmetic and its edge cases. This benchmark does not measure natural-language comprehension or generalization to new formulas.

| Policy | Correct single greedy program | Correct single sampled program | Verified search | Mean expanded states |
| --- | --- | --- | --- | --- |
| Uniform search | — | — | 1,100/1,100 | 6.91 |
| Supervised | 1,100/1,100 | 1,065/1,100 | 1,100/1,100 | 5.18 |
| After verifiable rewards | 1,100/1,100 | 1,090/1,100 | 1,100/1,100 | 5.36 |

The reward stage improved the sampled result on this seed. It did not increase verified accuracy and slightly increased search work compared with the supervised policy. The deployed chat uses deterministic search. Use `npm run brain:test` and `UMMUKULSU_BRAIN_TEST=1 node --test tests/solar-math.test.mjs` to test gradients, constraints, input parsing, forged results and the real worker.

## Reference material for solar explanations

The authored equipment guidance draws on the US Department of Energy's [PV efficiency and temperature guide](https://www.energy.gov/cmei/systems/solar-photovoltaic-performance-and-efficiency-basics) and [system design guide](https://www.energy.gov/cmei/systems/solar-photovoltaic-system-design-basics) for module and inverter comparisons. The [PVWatts design guide](https://samrepo.nlr.gov/help/pvwatts_system_design.html) discusses tilt, azimuth and bifacial design. Sandia describes [inverter clipping](https://pvpmc.sandia.gov/modeling-guide/dc-to-ac-conversion/inverter-saturation-or-clipping/). The [SAM energy yield definition](https://samrepo.nlr.gov/help/mtp_kwhkwyear1.html) and [DOE operations guidance](https://www.energy.gov/cmei/femp/optimizing-solar-photovoltaic-performance-for-longevity) inform the explanations about comparing production and checking performance over time.

## Autopilot and permissions

Ask **What needs attention in Autopilot?** The API requires `automation.read` to supply a company's count of approved enabled reminder rules, waiting or running jobs and failed deliveries. The helper prioritizes reviewing exhausted deliveries, pending work or unconfigured rules. It links back to the existing Automation workspace.

This is a read-only review. The helper cannot activate rules, retry a delivery, send a message, create records or spend money. Existing approved reminder execution, human confirmations, opt-outs and schedules remain in the existing automation system. Nothing in model startup starts the reminder scheduler.

Public landing-page guidance stays in the browser. Signed-in customers can ask solar questions in the support bubble. Catalogue searches and personal record lookups keep their existing authorization.

## Local tools

- Company descriptions are editable drafts in English, Malayalam or Tamil generated from approved listing fields. The service formats the existing 300-character contract without asking the language model to invent facts.
- Explicit translation sends only the selected text and target language to the local helper. Exact English and Malayalam reference translations can work without the language weights. Other translations need the optional writer, are limited to 1,200 input characters and can fail while the writer is busy. The API checks figures and currency. Review translations before relying on them.
- Server voice input requires the local Whisper installation in the [voice setup](UMMUKULSU_AI_MASTER_BLUEPRINT.md#conversation-and-voice). Browser recognition requires on-device processing, and playback uses the server voice or a local browser voice. Prepare playback files separately with `npm run voice:download`. See [voice models](VOICE_MODELS.md).
- The API has no hosted inference fallback. Model files and runtime dependencies are downloaded only during setup. No hosted inference bill is required. Server memory, CPU, storage and hosting still cost money.

## Capacity and maintenance

The development machine used about 2 GB resident memory for the helper with the optional language model loaded. Budget for the API, database, UI and other processes as well. There is one helper per API process, so multiple replicas need their own capacity. This setup uses up to four CPU threads for language generation. Only one generated answer runs at a time. Other questions use grounded skill answers during loading, generation or model unavailability. Check latency and memory on the intended host before enabling the larger model there.

The API's existing health checks cover the application and database. The Python helper has no HTTP health URL. Check the tests below to verify actual inference. For a new development machine, prepare dependencies and weights before enabling the optional writer. Any future deployment requires Python, its dependencies and access to the prepared weights on the same host as the API.

## Extend and verify

Add synthetic examples in `brain/data/support.tsv` and answers in `brain/skills.py`. The training set is authored from the MY SOLAR workflows and public guidance. It contains no imported customer conversations or private business data. Keep new evaluation queries separate from training and review the expected answers with a domain expert. Run `npm run brain:train:solar` and restart the API after changing examples, feature logic or the expert bank. Use `npm run brain:train` for lightweight-only installations. Missing classifier weights trigger in-memory training. A stale fingerprint requires retraining.

```sh
npm run brain:test
npm run brain:evaluate
OPENBLAS_NUM_THREADS=1 npm run brain:benchmark
OPENBLAS_NUM_THREADS=1 npm run brain:evaluate:solar -- --benchmark
OPENBLAS_NUM_THREADS=1 npm run brain:scaling -- --attention
UMMUKULSU_BRAIN_TEST=1 UMMUKULSU_ADAPTER_TEST=1 node --test tests/ummukulsu-brain.test.mjs
UMMUKULSU_BRAIN_TEST=1 node --test tests/ummukulsu-brain.test.mjs
UMMUKULSU_WRITER_TEST=1 node --test tests/ummukulsu-brain.test.mjs
UMMUKULSU_BRAIN_TEST=1 npm run test:localdb -- ummukulsu-brain.integration.test.mjs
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
