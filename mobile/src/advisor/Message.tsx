import { Platform, StyleSheet, Text, View } from 'react-native';
import { advisorBlocks, inlineParts, isHebrewText } from '@/advisor-content';
import type { AdvisorMessage } from '@/mobile-api';
import { useAppColors } from '@/theme';
import { textAlignment } from './direction';
import { ReplyChart } from './ReplyChart';
import { ReplyTable } from './ReplyTable';

function formattedReply(text: string) {
  return inlineParts(text).map((part, index) =>
    part.kind === 'plain' ? (
      part.text
    ) : (
      <Text key={index} style={styles[part.kind]}>
        {part.text}
      </Text>
    ),
  );
}

/** A question in a bubble at the end side, or a reply straight on the page. */
export function Message({ message, writing }: { message: AdvisorMessage; writing: boolean }) {
  const colors = useAppColors();

  if (message.role === 'user') {
    return (
      <View style={[styles.bubble, { backgroundColor: colors.fill }]}>
        <Text
          selectable
          style={[
            styles.question,
            { color: colors.ink, textAlign: textAlignment(isHebrewText(message.content)) },
          ]}
        >
          {message.content}
        </Text>
      </View>
    );
  }

  const blocks = advisorBlocks(message.content);
  return (
    <View style={styles.reply}>
      {blocks.map((block, index) =>
        block.kind === 'table' ? (
          <ReplyTable key={index} headers={block.headers} rows={block.rows} />
        ) : (
          <Text
            key={index}
            selectable
            style={[
              styles.answer,
              { color: colors.ink, textAlign: textAlignment(isHebrewText(block.text)) },
            ]}
          >
            {formattedReply(block.text)}
            {writing && index === blocks.length - 1 ? (
              <View style={[styles.caret, { backgroundColor: colors.ink }]} />
            ) : null}
          </Text>
        ),
      )}
      {message.chart ? <ReplyChart chart={message.chart} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    alignSelf: 'flex-end',
    maxWidth: '82%',
    borderRadius: 22,
    borderCurve: 'continuous',
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginBottom: 16,
  },
  question: { fontSize: 17, lineHeight: 23, writingDirection: 'auto' },
  reply: { gap: 16, marginBottom: 28 },
  answer: { fontSize: 17, lineHeight: 26, writingDirection: 'auto' },
  bold: { fontWeight: '700' },
  code: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  amount: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  caret: { width: 2, height: 18 },
});
