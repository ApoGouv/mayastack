import React from "react";
import { useDisplaySettings } from "@/hooks/useDisplaySettings";
import { rgbaToCss } from "@utils/colors";
import type { RgbaColor } from "@/types/colors";
import SvgBackground from "@components/svg/SvgBackground";
import SvgGrid from "@components/svg/SvgGrid";
import GlyphStackGroup from "@components/GlyphStackGroup";

interface MayanRendererProps {
  /** Each group is a base-20 digit array */
  digitGroups: number[][];
  /** Height per glyph step */
  heightPerGlyphStack?: number;
  /** Horizontal scale factor for glyphs */
  scale?: number;
  /** Width allocated for each glyph stack group */
  widthPerGroup?: number;
  /** Horizontal spacing between groups */
  spacing?: number;
  /** Export ref for saving */
  exportRef?: React.RefObject<SVGSVGElement | null>;
  /** The background colour, in place of the display settings' (used when undefined) */
  backgroundColor?: RgbaColor;
  /** The glyph colour, in place of the display settings' (used when undefined) */
  glyphColor?: RgbaColor;
  /**
   * Whether the grid is drawn, in place of the display settings' Show Grid (used when undefined).
   * Lets a second renderer on the page, such as a preview, leave out the grid and so its fixed
   * pattern ID, whatever the main viewer shows
   */
  showGrid?: boolean;
}

const MayanRenderer: React.FC<MayanRendererProps> = ({
  digitGroups,
  heightPerGlyphStack = 100,
  scale = 1,
  widthPerGroup = 100,
  spacing = 25,
  exportRef,
  backgroundColor: backgroundColorOverride,
  glyphColor: glyphColorOverride,
  showGrid: showGridOverride
}) => {
  const settings = useDisplaySettings();
  const backgroundColor = backgroundColorOverride ?? settings.backgroundColor;
  const glyphColor = glyphColorOverride ?? settings.glyphColor;
  const showGrid = showGridOverride ?? settings.showGrid;

  // Calculate SVG dimensions
  const totalWidth =
    digitGroups.length > 1
      ? widthPerGroup * digitGroups.length + spacing * (digitGroups.length - 1)
      : widthPerGroup;

  const maxHeight =
    Math.max(...digitGroups.map((d) => d.length)) * heightPerGlyphStack;

  return (
    <svg
      ref={exportRef}
      width={totalWidth}
      height={maxHeight}
      viewBox={`0 0 ${totalWidth} ${maxHeight}`}
      xmlns="http://www.w3.org/2000/svg"
      xmlnsXlink="http://www.w3.org/1999/xlink"
      className="mep-svg"
      style={{ color: rgbaToCss(glyphColor) }}
    >
      <SvgBackground fill={rgbaToCss(backgroundColor)} />
      <SvgGrid show={showGrid} />

      {digitGroups.map((digits, idx) => (
        <GlyphStackGroup
          key={idx}
          digits={digits}
          centerX={idx * (widthPerGroup + spacing) + widthPerGroup / 2}
          totalHeight={maxHeight}
          heightPerGlyphStack={heightPerGlyphStack}
          scale={scale}
        />
      ))}
    </svg>
  );
};

export default MayanRenderer;
