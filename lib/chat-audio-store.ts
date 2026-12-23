import { useSyncExternalStore } from 'react';
import { Alert } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, AudioPlayer } from 'expo-audio';
import { resolveChatFileUrl } from './chat-files';
import { log } from '../lib/logger';
import { toast } from '../lib/toast';

/**
 * Tiny external store for voice-note playback. Rows subscribe to their own URL only, so
 * playback progress ticks never re-render the screen or unrelated message rows.
 */
export interface AudioPlaybackState {
  url: string | null;
  isPlaying: boolean;
  position: number;
  duration: number;
}

const IDLE: AudioPlaybackState = { url: null, isPlaying: false, position: 0, duration: 0 };

let state: AudioPlaybackState = IDLE;
let player: AudioPlayer | null = null;
const listeners = new Set<() => void>();

function setState(next: AudioPlaybackState) {
  state = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function releasePlayer() {
  if (!player) return;
  try {
    player.pause();
    player.release();
  } catch {
    // already released
  }
  player = null;
}

export async function toggleAudio(url: string): Promise<void> {
  try {
    if (player && state.url === url) {
      if (state.isPlaying) {
        player.pause();
        setState({ ...state, isPlaying: false });
      } else {
        player.play();
        setState({ ...state, isPlaying: true });
      }
      return;
    }

    releasePlayer();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    const next = createAudioPlayer(await resolveChatFileUrl(url));
    player = next;
    setState({ url, isPlaying: true, position: 0, duration: 0 });
    next.addListener('playbackStatusUpdate', (status) => {
      if (player !== next || !status.isLoaded) return;
      if (status.didJustFinish) {
        setState({ url, isPlaying: false, position: 0, duration: status.duration || 0 });
      } else {
        setState({
          url,
          isPlaying: status.playing ?? state.isPlaying,
          position: status.currentTime,
          duration: status.duration || 0,
        });
      }
    });
    next.play();
  } catch (err) {
    log.error('Audio playback error:', err);
    toast.fromAlert('Audio Error', 'Could not play voice note.');
  }
}

export function stopAudio() {
  releasePlayer();
  setState(IDLE);
}

/** Playback state for one URL; every other URL gets the same frozen idle object. */
export function useAudioPlayback(url: string): AudioPlaybackState {
  return useSyncExternalStore(
    subscribe,
    () => (state.url === url ? state : IDLE),
    () => IDLE
  );
}
