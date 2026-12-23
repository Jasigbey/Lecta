import React from 'react';
import { Image, ImageProps, View } from 'react-native';
import { isPrivateRef, useResolvedUrl } from '../../lib/chat-files';

/**
 * Drop-in for <Image> whose `source.uri` may point at a private file
 * (`storage://…` or an old public URL from a now-private bucket). The link is
 * signed first; until then an empty box of the same size holds the space.
 */
export function SignedImage({ source, style, ...rest }: ImageProps) {
  const uri = source && typeof source === 'object' && !Array.isArray(source) ? (source as { uri?: string }).uri : undefined;
  const resolved = useResolvedUrl(uri);

  if (uri && isPrivateRef(uri)) {
    if (!resolved) return <View style={style as any} />;
    return <Image {...rest} style={style} source={{ ...(source as object), uri: resolved }} />;
  }
  return <Image {...rest} style={style} source={source} />;
}
