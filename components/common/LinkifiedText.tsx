import React from 'react';
import { Text, TextStyle, StyleProp, StyleSheet } from 'react-native';
import { openLink } from '../../lib/open-link';

interface LinkifiedTextProps {
  text: string;
  style?: StyleProp<TextStyle>;
  linkStyle?: StyleProp<TextStyle>;
  numberOfLines?: number;
  selectable?: boolean;
}

// Matches URLs starting with http://, https://, or www.
const URL_REGEX = /((?:https?:\/\/|www\.)[^\s/$.?#].[^\s]*)/gi;

export function LinkifiedText({
  text,
  style,
  linkStyle,
  numberOfLines,
  selectable,
}: LinkifiedTextProps) {
  if (!text) {
    return null;
  }

  // If there are no links, return plain text for maximum performance
  if (!text.includes('http://') && !text.includes('https://') && !text.includes('www.')) {
    return (
      <Text style={style} numberOfLines={numberOfLines} selectable={selectable}>
        {text}
      </Text>
    );
  }

  const elements: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  // Reset regex index
  URL_REGEX.lastIndex = 0;

  while ((match = URL_REGEX.exec(text)) !== null) {
    const matchIndex = match.index;
    const rawUrl = match[0];

    // Push preceding non-link text
    if (matchIndex > lastIndex) {
      elements.push(
        <Text key={`text-${lastIndex}`}>
          {text.substring(lastIndex, matchIndex)}
        </Text>
      );
    }

    // Strip trailing punctuation often typed at the end of a sentence (., ) ! ? : ;)
    const cleanUrl = rawUrl.replace(/[.,!?;:)]+$/, '');
    const trailingPunc = rawUrl.slice(cleanUrl.length);

    elements.push(
      <Text
        key={`link-${matchIndex}`}
        style={[styles.link, linkStyle]}
        onPress={() => openLink(cleanUrl)}
        accessibilityRole="link"
      >
        {cleanUrl}
      </Text>
    );

    if (trailingPunc) {
      elements.push(
        <Text key={`punc-${matchIndex}`}>
          {trailingPunc}
        </Text>
      );
    }

    lastIndex = matchIndex + rawUrl.length;
  }

  // Push remaining text after the last match
  if (lastIndex < text.length) {
    elements.push(
      <Text key={`text-end-${lastIndex}`}>
        {text.substring(lastIndex)}
      </Text>
    );
  }

  return (
    <Text style={style} numberOfLines={numberOfLines} selectable={selectable}>
      {elements}
    </Text>
  );
}

const styles = StyleSheet.create({
  link: {
    color: '#5b5bd6',
    textDecorationLine: 'underline',
  },
});
