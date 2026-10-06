import QRCode from "qrcode";
export default async function QR({
  token,
  label,
}: {
  token: string;
  label: string;
}) {
  const image = await QRCode.toDataURL(token, {
    width: 160,
    margin: 2,
    errorCorrectionLevel: "M",
  });
  return (
    <div className="qr-card">
      <img src={image} width="160" height="160" alt={label} />
      <div>
        <small>{label}</small>
        <p className="token">{token}</p>
        <p className="muted">
          Scan or copy this identity token. Fueling still requires server
          authorization.
        </p>
      </div>
    </div>
  );
}
