"use client";
import { useEffect, useRef, useState } from "react";
import type P5 from "p5";

type Note =
  | "C" | "C#" | "D" | "D#" | "E"
  | "F" | "F#" | "G" | "G#" | "A" | "A#" | "B";

export default function Canvas({note}: {note?: Note}) {
    const [color] = useState<[number, number, number]>([0, 255, 0]);
    const canvasRef = useRef<HTMLDivElement | null>(null);
    const canvasWidth = 800;
    const canvasHeight = 400;

    useEffect(() => {
        let p5Instance: P5 | undefined;
        (async () => {
        const P5Constructor = (await import("p5")).default;

        p5Instance = new P5Constructor((sketch: P5) => {
            sketch.setup = () => {
            sketch.createCanvas(canvasWidth, canvasHeight);
            };

            sketch.draw = () => {
            // sketch.background(220);
            sketch.clear();
                if (note) {
                    const xPos = mapNotes(note)
                    sketch.fill(color);
                    sketch.ellipse(xPos + 75, canvasHeight / 2, 100, 100);
                }
            };
        }, canvasRef.current!);
        })();

        const spacing = canvasWidth /13;
        const notePositions = {
                C: 0 * spacing,
                "C#": 1 * spacing,
                D: 2 * spacing,
                "D#": 3 * spacing,
                E: 4 * spacing,
                F: 5 * spacing,
                "F#": 6 * spacing,
                G: 7 * spacing,
                "G#": 8 * spacing,
                A: 9 * spacing,
                "A#": 10 * spacing,
                B: 11 * spacing,
            }
        const mapNotes = (note: keyof typeof notePositions): number => {
            
            return notePositions[note] || 0;
        }
        return () => {
            p5Instance?.remove();
        };
    }, [color, note]);

    return <div ref={canvasRef}></div>
}
