import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <main
      style={{
        minHeight: "100vh",
        width: "100%",
        background: "#FFF8F0",
        color: "#14120F",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        position: "relative",
        overflow: "hidden",
        fontFamily: "var(--font-inter), 'Inter', system-ui, sans-serif",
      }}
    >
      {/* Subtle geometric accents matching the AhluDev / Ahluu Bi theme */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          top: -60,
          left: -60,
          width: 210,
          height: 210,
          borderRadius: 48,
          background: "#FFC93C",
          border: "3px solid #14120F",
          transform: "rotate(-12deg)",
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          bottom: -70,
          right: -50,
          width: 230,
          height: 230,
          borderRadius: 52,
          background: "#12B8A6",
          border: "3px solid #14120F",
          transform: "rotate(14deg)",
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          top: "18%",
          right: "10%",
          width: 48,
          height: 48,
          borderRadius: "50%",
          background: "#FF3D8B",
          border: "3px solid #14120F",
          boxShadow: "4px 4px 0 #14120F",
        }}
      />

      <div
        style={{
          position: "relative",
          zIndex: 5,
          maxWidth: 540,
          width: "100%",
          background: "#FFFFFF",
          border: "3px solid #14120F",
          borderRadius: 28,
          boxShadow: "10px 10px 0 #14120F",
          padding: "40px 32px",
          textAlign: "center",
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: 72,
            height: 72,
            background: "#2D5BFF",
            border: "3px solid #14120F",
            borderRadius: 20,
            boxShadow: "5px 5px 0 #14120F",
            marginBottom: 20,
          }}
        >
          <svg
            width="72%"
            viewBox="0 0 120 120"
            role="img"
            aria-label="Logo AhluDev"
          >
            <polygon
              points="60,6 106,33 106,87 60,114 14,87 14,33"
              fill="#14120F"
            />
            <polyline
              points="30,88 60,28 90,88"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="9"
            />
            <polygon points="54,58 54,76 72,67" fill="#FF6B1A" />
          </svg>
        </div>

        <p
          style={{
            margin: "0 auto 12px",
            display: "inline-block",
            background: "#FFC93C",
            border: "2px solid #14120F",
            borderRadius: 999,
            padding: "4px 14px",
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: "0.04em",
            textTransform: "uppercase",
          }}
        >
          Erreur 404
        </p>

        <h1
          style={{
            margin: 0,
            fontFamily: "var(--font-space-grotesk), 'Space Grotesk', sans-serif",
            fontSize: "clamp(64px, 14vw, 108px)",
            lineHeight: 0.95,
            fontWeight: 700,
            letterSpacing: "-0.04em",
            color: "#14120F",
          }}
        >
          4<span style={{ color: "#FF6B1A" }}>0</span>4
        </h1>

        <h2
          style={{
            margin: "16px 0 8px",
            fontFamily: "var(--font-space-grotesk), 'Space Grotesk', sans-serif",
            fontSize: 24,
            fontWeight: 700,
          }}
        >
          Page introuvable
        </h2>

        <p
          style={{
            margin: "0 auto 28px",
            maxWidth: 380,
            fontSize: 15,
            lineHeight: 1.6,
            color: "#5C554C",
          }}
        >
          Cette page n’existe pas ou vous n’avez pas les droits nécessaires pour y accéder.
        </p>

        <Link
          href="/"
          className="brut-btn"
          style={{
            background: "#FF6B1A",
            color: "#14120F",
            textDecoration: "none",
            border: "3px solid #14120F",
            borderRadius: 14,
            boxShadow: "4px 4px 0 #14120F",
            padding: "12px 24px",
          }}
        >
          <ArrowLeft size={17} strokeWidth={2.4} />
          Retour à l’accueil
        </Link>
      </div>
    </main>
  );
}
