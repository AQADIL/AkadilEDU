import numpy as np
import torch
from torch import nn


class KnowledgeTracer(nn.Module):
    def __init__(self, skills, hidden=96, embedding=48, dropout=.2):
        super().__init__()
        self.interactions = nn.Embedding(2 * (skills + 1) + 1, embedding, padding_idx=0)
        self.recurrent = nn.LSTM(embedding, hidden, batch_first=True)
        self.dropout = nn.Dropout(dropout)
        self.output = nn.Linear(hidden, skills + 1)

    def forward(self, previous, target):
        history, _ = self.recurrent(self.interactions(previous))
        logits = self.output(self.dropout(history))
        return logits.gather(2, target.unsqueeze(-1)).squeeze(-1)


def collate(windows):
    batch, length = len(windows), max(len(window[0]) for window in windows)
    previous = np.zeros((batch, length), dtype=np.int64)
    target = np.zeros_like(previous)
    labels = np.zeros((batch, length), dtype=np.float32)
    rows = np.zeros_like(previous)
    mask = np.zeros((batch, length), dtype=bool)
    for index, values in enumerate(windows):
        count = len(values[0])
        for array, value in zip([previous, target, labels, rows, mask], values):
            array[index, :count] = value
    return tuple(torch.from_numpy(value) for value in (previous, target, labels, rows, mask))


def predict(model, windows, device, total_rows, prior):
    result = np.full(total_rows, np.nan, dtype=np.float64)
    model.eval()
    with torch.inference_mode():
        for start in range(0, len(windows), 64):
            previous, target, _, rows, mask = collate(windows[start:start + 64])
            probability = model(previous.to(device), target.to(device)).sigmoid().cpu()
            probability[target == 0] = prior
            result[rows[mask].numpy()] = probability[mask].numpy()
    return result
