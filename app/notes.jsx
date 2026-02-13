"use client";

import { useState } from "react"
import Canvas from './canvas';

export default function Notes() {
    const [detectedNotes, setDetectedNotes] = useState("C");
    // const scales = {
    //     major: ["C", "D", "E", "F", "G", "A", "B"],
    //     minor: ["A", "B", "C", "D", "E", "F", "G"],
    //     pentatonicMajor: ["C", "D", "E", "G", "A"],
    //     pentatonicMinor: ["A", "C", "D", "E", "G"],
    //     blues: ["C", "Eb", "F", "Gb", "G", "Bb"],
    //     dorian: ["D", "E", "F", "G", "A", "B", "C"],
    //     mixolydian: ["G", "A", "B", "C", "D", "E", "F"],
    //     harmonicMinor: ["A", "B", "C", "D", "E", "F", "G#"]
    // };
     const scales = [
        "C", "C#", "D", "D#", "E", "F",
        "F#", "G", "G#", "A", "A#", "B"]

    return (
        <section>
            <div>Detected Notes: {detectedNotes}</div>
            <Canvas note={detectedNotes}/>
        </section>
    )
}