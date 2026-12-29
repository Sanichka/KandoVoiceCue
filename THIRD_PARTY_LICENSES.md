# Third-Party Licenses

KandoVoiceCue bundles and integrates the following open-source third-party components:

## tinyasr
- **Source:** https://github.com/dkaraush/tinyasr
- **Models:** https://huggingface.co/TelegramMessenger/TinyASR
- **License:** Apache License 2.0 (https://www.apache.org/licenses/LICENSE-2.0)
- **Bundled Files:** `public/wasm/tinyasr.wasm`, `public/wasm/tinyasr-relaxed.wasm`
- **On-Demand Downloaded Models:** `en-ru-uk.tzf.gz`, `pl-cs-sk.tzf.gz`, `fr-de.tzf.gz` (cached locally in browser Cache API)

## Silero VAD
- **Source:** https://github.com/snakers4/silero-vad
- **License:** MIT License
- **Usage:** On-demand downloaded `silero_vad.onnx.gz` used by tinyasr for voice activity detection.
