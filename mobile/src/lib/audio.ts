import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { setAudioModeAsync } from 'expo-audio';
import { api } from './api';

/**
 * Clips are files named by their content hash, so once fetched they never change. On a phone each one is kept in the
 * cache folder, which makes lessons play instantly and work offline after the first time; on the web the browser's
 * own cache does the same (the API serves them as immutable).
 */
export const absoluteUrl = (url: string) => (/^https?:\/\//.test(url) ? url : `${api.baseUrl}${url}`);

const pending = new Map<string, Promise<string>>();

/** A playable URI for [url]: the local copy when there is one, fetching it first. Falls back to streaming. */
export function cachedClip(url: string): Promise<string> {
  const remote = absoluteUrl(url);
  let entry = pending.get(remote);
  if (!entry) {
    entry = Platform.OS === 'web' ? warmBrowserCache(remote) : download(remote);
    pending.set(remote, entry);
  }
  return entry;
}

/** Fetches the clips the next exercises need while the learner works on this one. */
export const prefetchClips = (urls: (string | undefined | null)[]) => urls.forEach((url) => url && void cachedClip(url));

async function warmBrowserCache(remote: string) {
  await fetch(remote, { mode: 'no-cors' }).catch(() => {});
  return remote;
}

async function download(remote: string) {
  try {
    const folder = new Directory(Paths.cache, 'audio');
    if (!folder.exists) folder.create({ intermediates: true, idempotent: true });
    const file = new File(folder, remote.split('/').pop()!.replace(/[^\w.-]/g, '_'));
    if (file.exists) return file.uri;
    return (await File.downloadFileAsync(remote, file)).uri;
  } catch {
    pending.delete(remote); // try again next time; meanwhile, stream it
    return remote;
  }
}

/** Plays through the silent switch (a lesson's sound is the point), and only asks for the mic while recording. */
export function configureAudio(recording = false) {
  return setAudioModeAsync({ playsInSilentMode: true, allowsRecording: recording }).catch(() => {});
}
