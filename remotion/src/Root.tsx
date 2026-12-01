import React from "react";
import { Composition } from "remotion";
import { CapableX, CAPX_TOTAL } from "./capx/CapableX";
import { FontFaces } from "./design-system";
import { MotionLesson, assertRenderable, type MotionLessonProps } from "./motion/MotionLesson";
import { buildLesson, LESSON_IDS } from "../../app/src/capx/motion/lessons.ts";
import { dimensions, durationInFrames } from "../../app/src/capx/motion/spec.ts";

const Lesson: React.FC<MotionLessonProps> = (props) => <MotionLesson {...props} fonts={<FontFaces />} />;

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition id="CapableX" component={CapableX} durationInFrames={CAPX_TOTAL} fps={30} width={1920} height={1080} />
      {LESSON_IDS.map((id) => {
        const spec = buildLesson(id);
        const { width, height } = dimensions(spec.aspect);
        return (
          <Composition key={id} id={id} component={Lesson} durationInFrames={durationInFrames(spec)} fps={30} width={width} height={height}
            defaultProps={{ spec }} calculateMetadata={({ props }) => {
              const checked = assertRenderable(props.spec);
              return { durationInFrames: durationInFrames(checked), ...dimensions(checked.aspect) };
            }} />
        );
      })}
      {/* Any validated spec (for example a reviewed model draft) renders through this composition with --props. */}
      <Composition id="MotionLesson" component={Lesson} durationInFrames={buildLesson("reel-key-scope").scenes.reduce((n, s) => n + s.durationInFrames, 0)} fps={30}
        width={1080} height={1920} defaultProps={{ spec: buildLesson("reel-key-scope") }} calculateMetadata={({ props }) => {
          const checked = assertRenderable(props.spec);
          return { durationInFrames: durationInFrames(checked), ...dimensions(checked.aspect) };
        }} />
    </>
  );
};
