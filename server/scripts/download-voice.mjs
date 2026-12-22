import { ensureSpeechModel, speechModelDir, speechModelReady } from '../sia/speech.js';
import { indicLanguages } from '../sia/speech-models.js';

try {
  if (process.env.SIA_VOICE_DOWNLOAD === 'false' && !speechModelReady())
    throw new Error(`Voice model download is disabled and the files are missing from ${speechModelDir()}.`);
  const started = Date.now();
  await ensureSpeechModel('en',{install:true});
  if (!speechModelReady()) throw new Error('The voice model files are incomplete.');
  if (!process.argv.includes('--english-only')) {
    for (const code of indicLanguages) {
      await ensureSpeechModel(code,{install:true});
      if (!speechModelReady(code)) throw new Error('Missing pronunciation data for ' + code);
      console.log('Verified pronunciation model for ' + code + '.');
    }
  }
  console.log(`Voice model ready in ${speechModelDir()} (${Math.round((Date.now() - started) / 1000)}s).`);
} catch (error) {
  console.error('Voice model preparation failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exit(1);
}
