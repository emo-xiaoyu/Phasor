import React from "react";
import { Composition } from "remotion";
import { PhasorDouyin } from "./PhasorDouyin";
import { VibeAppreciation } from "./VibeAppreciation";
import { VibeStory } from "./story/VibeStory";
import { PhasorPureCodePromo } from "./purecode/PhasorPureCodePromo";
import { PhasorCinematicPromo } from "./cinematic/PhasorCinematicPromo";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="PhasorCinematicPromo"
        component={PhasorCinematicPromo}
        durationInFrames={1260}
        fps={30}
        width={1920}
        height={1080}
      />
      <Composition
        id="PhasorPureCodePromo"
        component={PhasorPureCodePromo}
        durationInFrames={1500}
        fps={30}
        width={1920}
        height={1080}
      />
      <Composition
        id="PhasorVibeStory"
        component={VibeStory}
        durationInFrames={1800}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="PhasorVibeAppreciation"
        component={VibeAppreciation}
        durationInFrames={1860}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="PhasorDouyin"
        component={PhasorDouyin}
        durationInFrames={1920}
        fps={30}
        width={1080}
        height={1920}
      />
    </>
  );
};
