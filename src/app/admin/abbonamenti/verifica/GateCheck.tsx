"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { checkPassAtGate, type GateState } from "@/lib/admin/pass-actions";
import { formatEuroAmount, type EntryVerdict } from "@/lib/pass/pricing";
import pass from "../abbonamenti.module.css";

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorConstructor = new (options: { formats: string[] }) => Detector;

const INVALID_REASONS: Record<Extract<EntryVerdict, { kind: "invalid" }>["reason"], string> = {
  unknown: "Codice sconosciuto.",
  pending: "Pagamento non concluso.",
  revoked: "Pass revocato.",
  refunded: "Pass rimborsato.",
  "other-city": "Pass di un'altra coppa.",
};

const initial: GateState = { status: "idle" };

function Verdict({ state }: { state: Extract<GateState, { status: "checked" }> }) {
  const { verdict } = state;
  const tone =
    verdict.kind === "included" ? pass.gateIn : verdict.kind === "pay" ? pass.gatePay : pass.gateOut;
  const title =
    verdict.kind === "included"
      ? "Entra"
      : verdict.kind === "pay"
        ? `${formatEuroAmount(verdict.amountCents)} euro`
        : verdict.kind === "no-day"
          ? "Nessuna serata oggi"
          : "Non valido";

  return (
    <section className={`${pass.gateResult} ${tone}`} aria-live="assertive" aria-atomic="true">
      <p className={pass.gateTitle}>{title}</p>
      {state.holderName ? <p className={pass.gateName}>{state.holderName}</p> : null}
      {verdict.kind === "included" ? (
        <p className={pass.gateLine}>Ingresso compreso nel pass.</p>
      ) : null}
      {verdict.kind === "pay" ? (
        <p className={pass.gateLine}>
          Incassa {formatEuroAmount(verdict.amountCents)} euro.
          {verdict.listCents !== verdict.amountCents
            ? ` Listino ${formatEuroAmount(verdict.listCents)}, con il pass ${formatEuroAmount(verdict.amountCents)}.`
            : ""}
        </p>
      ) : null}
      {verdict.kind === "no-day" ? (
        <p className={pass.gateLine}>Il pass è valido, ma oggi non c&apos;è una serata a listino.</p>
      ) : null}
      {verdict.kind === "invalid" ? (
        <p className={pass.gateLine}>{INVALID_REASONS[verdict.reason]}</p>
      ) : null}
      <p className={pass.gateMeta}>
        {[state.competitionName, state.phaseLabel, state.code].filter(Boolean).join(" · ")}
      </p>
    </section>
  );
}

export function GateCheck() {
  const [state, action, pending] = useActionState(checkPassAtGate, initial);
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [canScan, setCanScan] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setCanScan("BarcodeDetector" in window && Boolean(navigator.mediaDevices?.getUserMedia));
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (state.status === "checked") inputRef.current?.focus();
  }, [state]);

  const stopScan = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setScanning(false);
  };

  useEffect(() => stopScan, []);

  const startScan = async () => {
    setScanError(null);
    const Ctor = (window as unknown as { BarcodeDetector?: DetectorConstructor }).BarcodeDetector;
    if (!Ctor) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      setScanning(true);
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      const detector = new Ctor({ formats: ["qr_code"] });
      const tick = async () => {
        if (!streamRef.current) return;
        try {
          const [found] = await detector.detect(video);
          if (found?.rawValue && inputRef.current) {
            inputRef.current.value = found.rawValue;
            stopScan();
            formRef.current?.requestSubmit();
            return;
          }
        } catch {
          // frame non pronto: si riprova al giro dopo
        }
        window.setTimeout(tick, 200);
      };
      tick();
    } catch {
      stopScan();
      setScanError("La fotocamera non è disponibile. Scrivi il codice.");
    }
  };

  return (
    <div className={pass.gate}>
      {state.status === "checked" ? <Verdict state={state} /> : null}

      <form ref={formRef} className={pass.gateForm} action={action} aria-busy={pending}>
        <label className={pass.gateLabel} htmlFor="gate-code">
          Codice del pass
        </label>
        <input
          ref={inputRef}
          id="gate-code"
          className={pass.gateInput}
          name="code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="XXXX-XXXX-XXXX-XXXX"
          required
        />
        <button className={pass.gateButton} type="submit" disabled={pending}>
          {pending ? "Controllo…" : "Controlla"}
        </button>
        {canScan ? (
          scanning ? (
            <button className={pass.gateGhost} type="button" onClick={stopScan}>
              Chiudi la fotocamera
            </button>
          ) : (
            <button className={pass.gateGhost} type="button" onClick={startScan}>
              Inquadra il QR
            </button>
          )
        ) : null}
        {scanError ? <p className={pass.muted}>{scanError}</p> : null}
      </form>

      <video
        ref={videoRef}
        className={pass.gateVideo}
        hidden={!scanning}
        muted
        playsInline
        aria-label="Inquadratura del QR"
      />
    </div>
  );
}
