import { VoiceOnboarding } from '../../onboarding/VoiceOnboarding';
/** The real voice setup without a session. Nothing can be saved from here: it is shown as "blocked". */
export default function Page() { return <VoiceOnboarding userLabel="Test User" blocked="Sample page: nothing is saved." />; }
