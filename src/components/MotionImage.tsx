import { useEffect, useState, useSyncExternalStore, type ImgHTMLAttributes } from 'react';
import {
  getAnimationActive,
  subscribeAnimationActive,
} from '../lib/motionState';
import {
  mayBeAnimated,
  resolveAnimatedSource,
  type AnimatedSourceInfo,
} from '../lib/animatedMedia';

interface MotionImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src: string;
}

/**
 * 替代普通 <img> 展示可能带动态帧的素材（桌面背景 / 装饰 / 牌组牌背牌面 / 编辑器预览）：
 * - 动效开启且页面可见：播放 GIF / 动态 WebP / APNG，循环次数已在读取时改成「无限循环」；
 * - 关闭动效（或页面切到后台/最小化）：换成静态首帧，暂停解码省资源；
 * - 重新开启动效/回到页面：恢复循环播放；任何一步失败都会退回原图，不会出现空白。
 * 静态图片直接走普通 <img>，没有额外开销。
 */
export function MotionImage({ src, onError, ...rest }: MotionImageProps) {
  const active = useSyncExternalStore(subscribeAnimationActive, getAnimationActive, getAnimationActive);
  const potential = mayBeAnimated(src);
  const [info, setInfo] = useState<AnimatedSourceInfo | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    setInfo(null);
    setFailedSrc(null);
    if (!potential) return;
    let alive = true;
    resolveAnimatedSource(src)
      .then((next) => {
        if (alive) setInfo(next);
      })
      .catch(() => {
        if (alive) setInfo(null);
      });
    return () => {
      alive = false;
    };
  }, [src, potential]);

  if (!potential) {
    return <img src={src} onError={onError} {...rest} />;
  }

  const animated = Boolean(info?.animated);
  const playSrc = info?.playSrc ?? src;
  const wantPlay = active && animated && failedSrc !== playSrc;
  let resolved: string;
  if (wantPlay) resolved = playSrc;
  else if (animated && info?.staticSrc && failedSrc !== info.staticSrc) resolved = info.staticSrc;
  else resolved = src;

  return (
    <img
      {...rest}
      src={resolved}
      data-motion-image={animated ? (wantPlay ? 'playing' : 'still') : undefined}
      onError={(event) => {
        if (resolved !== src) {
          // 循环版或静态首帧地址加载失败：退回原图（仍能显示，绝不空白）
          setFailedSrc(resolved);
          return;
        }
        onError?.(event);
      }}
    />
  );
}
