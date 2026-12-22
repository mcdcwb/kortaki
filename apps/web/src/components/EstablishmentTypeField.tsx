import { ESTABLISHMENT_TYPE_LABEL, ESTABLISHMENT_TYPES, type EstablishmentType } from '../lib/establishment-types'
import { SelectField } from './fields'

type Props = {
  value: EstablishmentType | ''
  onChange: (type: EstablishmentType) => void
  error?: string
}

/** "Tipo do negócio": Barbearia, Cabeleireiro(a), Salão de beleza or Manicure/Pedicure (sign-up and Ajustes). */
export function EstablishmentTypeField({ value, onChange, error }: Props) {
  return (
    <SelectField
      label="Tipo do negócio"
      value={value}
      onChange={(e) => onChange(e.target.value as EstablishmentType)}
      error={error}
    >
      {!value && (
        <option value="" disabled>
          Escolha o tipo
        </option>
      )}
      {ESTABLISHMENT_TYPES.map((type) => (
        <option key={type} value={type}>
          {ESTABLISHMENT_TYPE_LABEL[type]}
        </option>
      ))}
    </SelectField>
  )
}
