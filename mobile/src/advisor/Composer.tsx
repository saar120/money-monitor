import { SymbolView } from 'expo-symbols';
import type { RefObject } from 'react';
import { Pressable, StyleSheet, TextInput } from 'react-native';
import { GlassChrome } from '@/design/GlassButton';
import { t } from '@/localization';
import { useAppColors } from '@/theme';

export function Composer({
  inputRef,
  value,
  onChange,
  onSend,
  editable,
  canSend,
  hebrew,
}: {
  inputRef: RefObject<TextInput | null>;
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  editable: boolean;
  canSend: boolean;
  /** The language of the draft or the last question, which the box and its example follow. */
  hebrew: boolean;
}) {
  const colors = useAppColors();
  return (
    <GlassChrome style={[styles.composer, { borderColor: colors.line }]}>
      <TextInput
        ref={inputRef}
        accessibilityLabel={t('advisorMessage')}
        editable={editable}
        multiline
        onChangeText={onChange}
        placeholder={hebrew ? 'מה השתנה מהחודש שעבר?' : 'What changed since last month?'}
        placeholderTextColor={colors.muted}
        selectionColor={colors.ink}
        style={[styles.input, { color: colors.ink, textAlign: hebrew ? 'right' : 'left' }]}
        testID="advisor-input"
        value={value}
      />
      <Pressable
        accessibilityLabel={t('advisorSendMessage')}
        accessibilityRole="button"
        disabled={!canSend}
        hitSlop={8}
        onPress={onSend}
        style={({ pressed }) => [
          styles.send,
          { backgroundColor: canSend ? colors.ink : colors.faint },
          pressed && styles.pressed,
        ]}
        testID="advisor-send"
      >
        <SymbolView name="arrow.up" size={18} weight="semibold" tintColor={colors.onInk} />
      </Pressable>
    </GlassChrome>
  );
}

const styles = StyleSheet.create({
  composer: {
    marginHorizontal: 16,
    // Glass on white has no edge of its own, and this is where one types.
    borderWidth: 1,
    borderRadius: 26,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'flex-end',
    overflow: 'hidden',
  },
  // One line makes the box 52 high; it grows to five.
  input: {
    flex: 1,
    minHeight: 52,
    maxHeight: 140,
    paddingStart: 18,
    paddingEnd: 8,
    paddingTop: 15,
    paddingBottom: 15,
    fontSize: 17,
    lineHeight: 22,
    writingDirection: 'auto',
  },
  send: {
    width: 36,
    height: 36,
    margin: 8,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { transform: [{ scale: 0.97 }] },
});
