import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { cachedClip } from '@/lib/audio';
import { colours, radius, space } from '@/lib/theme';
import type { AudioClip } from '@/lib/types';
import { Feather, tap } from './ui';

/**
 * Plays a clip: a big speaker button, and a slower replay for hard sounds. [autoPlay] plays it once as soon as it is
 * ready, as listening exercises and new letters do. A placeholder clip says so, so nobody learns from a test voice.
 */
export function AudioPlayButton({ clip, autoPlay = false, size = 'large', label = 'Play the sound' }: {
  clip: AudioClip;
  autoPlay?: boolean;
  size?: 'large' | 'small';
  label?: string;
}) {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setUri(null);
    void cachedClip(clip.url).then((u) => live && setUri(u));
    return () => {
      live = false;
    };
  }, [clip.url]);

  const player = useAudioPlayer(uri ? { uri } : null);
  const status = useAudioPlayerStatus(player);
  const played = useRef(false);

  const play = (rate: number) => {
    player.setPlaybackRate(rate);
    void player.seekTo(0).then(() => player.play());
  };

  useEffect(() => {
    if (autoPlay && status.isLoaded && !played.current) {
      played.current = true;
      play(1);
    }
  }, [autoPlay, status.isLoaded]);

  const big = size === 'large';
  const ready = status.isLoaded;
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ disabled: !ready, busy: !ready }}
          disabled={!ready}
          onPress={() => (tap(), play(1))}
          style={({ pressed }) => [big ? styles.big : styles.small, status.playing && styles.playing, pressed && { transform: [{ translateY: 2 }] }]}
        >
          {ready ? <Feather name="volume-2" size={big ? 40 : 22} color={colours.white} /> : <ActivityIndicator color={colours.white} />}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Play it slowly"
          disabled={!ready}
          onPress={() => (tap(), play(0.6))}
          style={({ pressed }) => [big ? styles.slowBig : styles.slowSmall, pressed && { opacity: 0.7 }]}
        >
          <Text style={[styles.slowText, !big && { fontSize: 11 }]}>Slower</Text>
        </Pressable>
      </View>
      {clip.placeholder ? (
        <Text style={styles.placeholder} accessibilityLabel="Placeholder voice: not a real reciter. Don't learn pronunciation from it.">
          Placeholder voice · not a reciter
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  big: { width: 96, height: 96, borderRadius: 48, backgroundColor: colours.emerald, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 6, borderBottomColor: colours.emeraldDeep },
  small: { width: 48, height: 48, borderRadius: 24, backgroundColor: colours.emerald, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: colours.emeraldDeep },
  playing: { backgroundColor: colours.emeraldMid },
  slowBig: { paddingHorizontal: space.md, paddingVertical: 10, borderRadius: radius.round, borderWidth: 2, borderColor: colours.line, backgroundColor: colours.white },
  slowSmall: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.round, borderWidth: 2, borderColor: colours.line, backgroundColor: colours.white },
  slowText: { fontWeight: '800', color: colours.emerald, fontSize: 13 },
  placeholder: { fontSize: 12, fontWeight: '700', color: colours.goldDark, backgroundColor: colours.goldSoft, paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.round, overflow: 'hidden' },
});
