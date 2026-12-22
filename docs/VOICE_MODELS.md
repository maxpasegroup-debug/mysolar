# MY SOLAR read-aloud

The assistant uses a single local speaker reference for every server-generated clip. Synthetic audio is an approximation. The speaker's pronunciation, accent, rhythm and timbre can vary between languages.

## Run the server

Install workspace dependencies from the repository root. Run `npm run voice:download` before starting the server to prepare and verify model files. The running API uses local files only. The full cache requires about 1.54 GB. Reserve additional disk space for updates. In local tests, process memory exceeded 2 GB when several language models were resident. Allow headroom for the web app, native inference buffers and concurrent activity.

By default the cache contains `.voice-cache/chatterbox-turbo-onnx`, `.voice-cache/indic-tiny` and `.voice-cache/supertonic-3`. On a persistent volume, set `SIA_VOICE_MODEL_DIR` to the directory holding the existing Chatterbox files. The two pronunciation model directories go immediately inside that directory. The downloader checks file sizes and SHA-256 digests from `server/sia/speech-models.json` and installs complete files atomically. After downloading, set `SIA_VOICE_DOWNLOAD=false` for offline operation. The runtime never sends chat text or recordings to a model download host. The separate Translate button uses the local Ummukulsu helper.

For an installation with limited disk space, `npm run voice:download -- --english-only` prepares the shared voice and Supertonic models. With downloads disabled, the server can use lower-fidelity pronunciation data from the installed eSpeak NG package when optional models are absent.

## Playback behavior

- Opening an authorized chat warms the shared speech model and, when installed, the local recognizer. The browser can prepare the latest visible answer for Read aloud. Opening voice mode can also prepare the fixed Malayalam acknowledgement after microphone access. Set `SIA_VOICE_PRELOAD=false` to disable this preloading.
- One speech synthesis job runs at a time. Identical requests share the work. Read aloud joins the 24 kHz PCM sections into one WAV. Voice mode starts with a short section and prepares the next while playback is in progress. Slow synthesis can still cause gaps. Hiding the page, switching chats or stopping playback cancels pending work.
- Auto follows the language of each turn. Selecting English or Malayalam, or asking for one of them by voice, sets the reply language until Auto is selected or the call ends. The recognizer uses the selection to interpret short phrases. The exact mishearing “Can you speak in my name?” is treated as a request for Malayalam in hands-free mode. Editable recordings and typed messages keep their original wording. Captions are optional.
- The single spoken name in `server/sia/assets/voice-reference.wav` supplies the acoustic prompt and speaker embedding. The supplied clip is about one second long. It captures the pronunciation of the name but little of the speaker’s conversational rhythm. The server inserts the recording for supported spellings of Ummukulsu and Ummukulusu, including common Indian-script forms. Punctuation controls the short pauses around it.
- The five-second welcome in `client/public/assets/ummukulsu-welcome.wav` includes the recorded name. When changing speakers, update this file, its version in `vceo-welcome.js` and the three thinking sounds in `server/sia/assets` too. The welcome is a public asset. Only use recordings authorized for this purpose.
- Hands-free mode may play a short thinking sound while waiting for a long reply to finish preparing. Read-aloud has no filler sounds. The audio processor shortens long model-generated silences while preserving ordinary pauses.
- English and other languages use an intermediate pronunciation track. A local Chatterbox encoder converts that track into acoustic tokens in windows of up to ten seconds, with cuts at quiet boundaries. The reference-conditioned decoder produces the audible voice.
- Malayalam, Hindi, Tamil, Telugu, Kannada, Bengali, Marathi, Gujarati, Odia, Punjabi and Assamese have individual neural pronunciation models and number handling. Supertonic handles English and 29 other languages with one shared network. Other supported languages use eSpeak NG pronunciation data. The picker marks approximate readings for languages without a dedicated path. Those readings use related spelling rules, script detection or transliteration, and can mispronounce a name, word or entire phrase.
- Set `SIA_VOICE_ENABLED=false` to disable server speech. A supported device voice can still read replies in that mode.

## Sources and notices

[Chatterbox Turbo ONNX](https://huggingface.co/ResembleAI/chatterbox-turbo-ONNX) by Resemble AI supplies the speech encoder and conditional decoder. The application uses the published quantized models and the [Chatterbox](https://github.com/resemble-ai/chatterbox) voice-conversion approach.

[Supertonic 3](https://huggingface.co/Supertone/supertonic-3) by Supertone supplies intermediate pronunciation. The model is subject to the [OpenRAIL-M license and use restrictions](https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE), including its redistribution and consent provisions. The downloaded cache includes the license. Keep it and the applicable use restrictions with any distribution or hosted offering of the model.

The pronunciation helper runs [eSpeak NG](https://github.com/espeak-ng/espeak-ng) as a standalone Node process using the [Echogarden Emscripten build](https://github.com/echogarden-project/espeak-ng-emscripten). The package contains its GPL-3.0 license. [AnyAscii](https://github.com/anyascii/anyascii) supplies character transliteration under the ISC license.

Sulabh Katiyar's **Indic Tiny TTS** models (2026) use the [AI4Bharat Rasa dataset](https://huggingface.co/datasets/ai4bharat/Rasa). The acoustic weights are unchanged and distributed by the authors under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The application adapts the inference and number normalization for JavaScript. The published training preparation resampled audio, filtered clips and normalized text. The model links below identify each language-specific release.

[Malayalam](https://huggingface.co/sulabhkatiyar/indic-tiny-tts-malayalam), [Hindi](https://huggingface.co/sulabhkatiyar/indic-tiny-tts-hindi), [Tamil](https://huggingface.co/sulabhkatiyar/indic-tiny-tts-tamil), [Telugu](https://huggingface.co/sulabhkatiyar/indic-tiny-tts-telugu), [Kannada](https://huggingface.co/sulabhkatiyar/indic-tiny-tts-kannada), [Bengali](https://huggingface.co/sulabhkatiyar/indic-tiny-tts-bengali), [Marathi](https://huggingface.co/sulabhkatiyar/indic-tiny-tts-marathi), [Gujarati](https://huggingface.co/sulabhkatiyar/indic-tiny-tts-gujarati), [Odia](https://huggingface.co/sulabhkatiyar/indic-tiny-tts-odia), [Punjabi](https://huggingface.co/sulabhkatiyar/indic-tiny-tts-punjabi), [Assamese](https://huggingface.co/sulabhkatiyar/indic-tiny-tts-assamese).

- Praveen Srinivasa Varadhan, Ashwin Sankar, Giri Raju and Mitesh M. Khapra. *Rasa: Building Expressive Speech Synthesis Systems for Indian Languages in Low-resource Settings*. INTERSPEECH 2024.
- Shivam Mehta, Ruibo Tu, Jonas Beskow, Éva Székely and Gustav Eje Henter. *Matcha-TTS: A fast TTS architecture with conditional flow matching*. ICASSP 2024.
- Hubert Siuzdak. [Vocos](https://huggingface.co/charactr/vocos-mel-24khz), *Closing the gap between time-domain and Fourier-based neural vocoders for high-quality audio synthesis*. ICLR 2024.

The number tables derive from AI4Bharat's Indic number words. The compressed lexicons include IndicXlit and CMU Pronouncing Dictionary material. See the [third-party license notices](VOICE_NOTICES.txt) for the terms and credits.
