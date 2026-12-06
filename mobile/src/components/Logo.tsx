import { Text, View } from 'react-native';
import { colours, fonts } from '@/lib/theme';

/** A placeholder mark: a gold "ق" (Qāf, for Quran) on an emerald tile, until a designed logo exists. */
export function Logo({ size = 96 }: { size?: number }) {
  return (
    <View
      accessibilityLabel="QuranLingo"
      style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: colours.emerald, alignItems: 'center', justifyContent: 'center', borderBottomWidth: size * 0.06, borderBottomColor: colours.emeraldDeep }}
    >
      <Text style={{ fontFamily: fonts.arabicBold, fontSize: size * 0.55, lineHeight: size * 0.9, color: colours.gold, marginTop: -size * 0.08 }}>ق</Text>
    </View>
  );
}
