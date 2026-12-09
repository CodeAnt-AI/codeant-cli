import { requestSettings } from './request.js';

export async function runPrInstructionsGet({ instructionsType, ...connection } = {}) {
  return requestSettings('/config/pullrequest/instructions/get', (tenant) => ({
    namespace: tenant.organization,
    author: '',
    instructions_type: instructionsType,
  }), connection);
}

export async function runPrInstructionsSave({ instructionType, filePattern, description, descriptionFile, instructionId, ...connection } = {}) {
  return requestSettings('/config/pullrequest/instructions/save', (tenant) => ({
    namespace: tenant.organization,
    author: '',
    instruction_type: instructionType,
    file_pattern: filePattern,
    description,
    description_file: descriptionFile,
    instruction_id: instructionId,
  }), connection);
}

export async function runPrInstructionsEdit({ instructionType, instructionId, description, descriptionFile, filePattern, ...connection } = {}) {
  return requestSettings('/config/pullrequest/instructions/edit', (tenant) => ({
    namespace: tenant.organization,
    author: '',
    instruction_type: instructionType,
    instruction_id: instructionId,
    description,
    description_file: descriptionFile,
    file_pattern: filePattern,
  }), connection);
}

export async function runPrInstructionsDelete({ instructionType, instructionId, ...connection } = {}) {
  return requestSettings('/config/pullrequest/instructions/delete', (tenant) => ({
    namespace: tenant.organization,
    author: '',
    instruction_type: instructionType,
    instruction_id: instructionId,
  }), connection);
}
