import React from 'react';
import { CropBox, ImageItem } from '../types';
import { getFillCoverRect, isExpanded } from '../utils/frame';
import { useFillBackground } from '../utils/fillBackground';
import { getOrientationCss, getOrientedImageLayout } from '../utils/imageProcessor';

/**
 * The source image rotated and mirrored exactly as it will be exported.
 * Fills its positioned parent, which must have the displayed image's aspect ratio.
 */
export const OrientedImage: React.FC<{ item: ImageItem; alt?: string }> = ({ item, alt = '' }) => (
  <img
    src={item.dataUrl}
    alt={alt}
    draggable={false}
    className="absolute max-w-none pointer-events-none select-none"
    style={{
      ...getOrientedImageLayout(item.originalWidth, item.originalHeight, item.reframe.rotation),
      transform: getOrientationCss(item.reframe),
    }}
  />
);

/**
 * The background of an enlarged frame, as export paints it: a solid colour or the blurred
 * photo stretched over the frame. Fills its positioned, clipping parent, which is the frame.
 */
export const FillLayer: React.FC<{ item: ImageItem; cropBox: CropBox }> = ({ item, cropBox }) => {
  const bg = useFillBackground(item);
  const fill = item.reframe.fill;

  if (fill?.mode === 'color') {
    const color = fill.color ?? bg?.edgeColor;
    return <div className="absolute inset-0" style={{ background: color ?? 'var(--color-well)' }} />;
  }

  const r = getFillCoverRect(cropBox);
  return (
    <div className="absolute inset-0 bg-well">
      {bg && (
        <img
          src={bg.url}
          alt=""
          draggable={false}
          className="absolute max-w-none pointer-events-none select-none"
          style={{
            left: `${((r.x - cropBox.x) / cropBox.width) * 100}%`,
            top: `${((r.y - cropBox.y) / cropBox.height) * 100}%`,
            width: `${(r.width / cropBox.width) * 100}%`,
            height: `${(r.height / cropBox.height) * 100}%`,
          }}
        />
      )}
    </div>
  );
};

/**
 * The cropped region of the oriented image, over its background when the frame is enlarged.
 * Fills its positioned, clipping parent, which must have the crop's aspect ratio.
 */
export const CroppedImage: React.FC<{ item: ImageItem; cropBox: CropBox; alt?: string }> = ({
  item,
  cropBox,
  alt,
}) => (
  <>
    {isExpanded(cropBox) && <FillLayer item={item} cropBox={cropBox} />}
    <div
      className="absolute pointer-events-none"
      style={{
        width: `${100 / cropBox.width}%`,
        height: `${100 / cropBox.height}%`,
        left: `${(-cropBox.x / cropBox.width) * 100}%`,
        top: `${(-cropBox.y / cropBox.height) * 100}%`,
      }}
    >
      <OrientedImage item={item} alt={alt} />
    </div>
  </>
);
