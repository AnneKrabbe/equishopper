"use client";

import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  /** Optional user-visible description for the show/hide control. */
  label?: string;
};

/** Reusable accessible show/hide password field; never stores password outside React input state. */
export default function PasswordInput({
  className = "",
  disabled,
  label = "adgangskode",
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        {...props}
        type={visible ? "text" : "password"}
        disabled={disabled}
        className={`${className} pr-12`}
      />
      <button
        type="button"
        aria-label={visible ? `Skjul ${label}` : `Vis ${label}`}
        aria-pressed={visible}
        title={visible ? "Skjul adgangskode" : "Vis adgangskode"}
        onClick={() => setVisible((current) => !current)}
        disabled={disabled}
        className="absolute inset-y-0 right-0 inline-flex w-12 items-center justify-center rounded-r-2xl text-stone-600 transition hover:text-[#063f32] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[#063f32] disabled:opacity-50"
      >
        {visible ? <EyeOff aria-hidden="true" size={20} /> : <Eye aria-hidden="true" size={20} />}
      </button>
    </div>
  );
}
