type AlertProps = {
  variant: "error" | "success";
  children: React.ReactNode;
};

const styles = {
  error: "border-danger-border bg-danger-bg text-danger",
  success: "border-success-border bg-success-bg text-success",
};

export default function Alert({ variant, children }: AlertProps) {
  return (
    <p
      role={variant === "error" ? "alert" : "status"}
      className={`rounded-control border px-3.5 py-2.5 text-sm ${styles[variant]}`}
    >
      {children}
    </p>
  );
}
