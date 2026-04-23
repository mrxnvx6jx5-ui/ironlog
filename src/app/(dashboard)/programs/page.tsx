export default function ProgramsPage() {
  return (
    <div style={{
      minHeight: "100vh",
      background: "#0f0f0f",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontFamily: "system-ui, sans-serif",
    }}>
      <div style={{ textAlign: "center" }}>
        <h1 style={{
          color: "#e8ff47",
          fontSize: "24px",
          fontWeight: "600",
          marginBottom: "8px",
        }}>
          IronLog
        </h1>
        <p style={{ color: "#666", fontSize: "14px" }}>
          You're logged in. Programs coming in Milestone 7.
        </p>
      </div>
    </div>
  );
}